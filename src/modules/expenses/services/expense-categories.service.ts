import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import {
  UniqueConstraintError,
  type Transaction,
  type WhereOptions,
} from 'sequelize';

import { ErrorCode } from '../../../common/constants/error-codes';
import {
  AppException,
  ResourceConflictException,
  ResourceNotFoundException,
} from '../../../common/exceptions/app.exception';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { plainFields } from '../../../common/utils/dto.util';
import { diffFields, pickDefined } from '../../../common/utils/object.util';
import { TransactionManager } from '../../../database/transaction.manager';
import { AuditService } from '../../audit/services/audit.service';
import type {
  CreateExpenseCategoryDto,
  ListExpenseCategoriesQueryDto,
  UpdateExpenseCategoryDto,
} from '../dto/expense.dto';
import { ExpenseCategory } from '../models/expense-category.model';

const ENTITY = 'ExpenseCategory';

/** Expense categories. Never deleted (expenses reference them); deactivate instead. */
@Injectable()
export class ExpenseCategoriesService {
  constructor(
    @InjectModel(ExpenseCategory)
    private readonly categoryModel: typeof ExpenseCategory,
    private readonly transactions: TransactionManager,
    private readonly audit: AuditService,
  ) {}

  list(query: ListExpenseCategoriesQueryDto): Promise<ExpenseCategory[]> {
    const where: WhereOptions<ExpenseCategory> = {};
    if (query.isActive !== undefined) where.isActive = query.isActive;
    return this.categoryModel.findAll({ where, order: [['name', 'ASC']] });
  }

  async get(id: string): Promise<ExpenseCategory> {
    const category = await this.categoryModel.findByPk(id);
    if (!category)
      throw new ResourceNotFoundException('Expense category not found');
    return category;
  }

  /** 422 unless the category exists and is active (for new or re-categorised expenses). */
  async assertUsable(id: string, transaction: Transaction): Promise<void> {
    const category = await this.categoryModel.findByPk(id, {
      attributes: ['id', 'isActive'],
      transaction,
    });
    if (!category?.isActive) {
      throw new AppException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        ErrorCode.BusinessRuleViolation,
        'The expense category does not exist or is inactive',
      );
    }
  }

  async create(
    dto: CreateExpenseCategoryDto,
    actor: AuthenticatedUser,
  ): Promise<ExpenseCategory> {
    try {
      return await this.transactions.run(async (transaction) => {
        const category = await this.categoryModel.create(plainFields(dto), {
          transaction,
        });
        await this.audit.record(
          {
            action: 'expense_category.created',
            entityType: ENTITY,
            entityId: category.id,
            changes: { code: category.code, name: category.name },
            actor,
          },
          transaction,
        );
        return category;
      });
    } catch (error) {
      throw this.mapUnique(error);
    }
  }

  async update(
    id: string,
    dto: UpdateExpenseCategoryDto,
    actor: AuthenticatedUser,
  ): Promise<ExpenseCategory> {
    try {
      await this.transactions.run(async (transaction) => {
        const category = await this.categoryModel.findByPk(id, {
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        if (!category)
          throw new ResourceNotFoundException('Expense category not found');
        const changes = pickDefined(dto);
        const diff = diffFields(category.get({ plain: true }), changes);
        if (Object.keys(diff).length === 0) return;
        category.set(changes);
        await category.save({ transaction });
        await this.audit.record(
          {
            action: 'expense_category.updated',
            entityType: ENTITY,
            entityId: id,
            changes: diff,
            actor,
          },
          transaction,
        );
      });
    } catch (error) {
      throw this.mapUnique(error);
    }
    return this.get(id);
  }

  private mapUnique(error: unknown): unknown {
    if (error instanceof UniqueConstraintError) {
      return new ResourceConflictException(
        'An expense category with this code or name already exists',
        ErrorCode.CodeAlreadyExists,
      );
    }
    return error;
  }
}
