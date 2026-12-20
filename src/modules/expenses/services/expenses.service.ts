import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import type { Includeable, Transaction, WhereOptions } from 'sequelize';

import { ErrorCode } from '../../../common/constants/error-codes';
import {
  AppException,
  ResourceNotFoundException,
} from '../../../common/exceptions/app.exception';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { dateOnlyInTimeZone } from '../../../common/utils/date.util';
import { normalizeMoney } from '../../../common/utils/money.util';
import { diffFields, pickDefined } from '../../../common/utils/object.util';
import { PaginatedResult } from '../../../common/utils/pagination.util';
import {
  andWhere,
  rangeWhere,
  searchWhere,
} from '../../../common/utils/query.util';
import {
  organisationConfig,
  type OrganisationConfig,
} from '../../../config/organisation.config';
import {
  DocumentNumberService,
  DocumentNumberType,
} from '../../../database/document-number.service';
import { TransactionManager } from '../../../database/transaction.manager';
import { AuditService } from '../../audit/services/audit.service';
import { LegacyProject } from '../../temple-development/models/legacy-project.model';
import { Temple } from '../../temples/models/temple.model';
import { TemplesService } from '../../temples/services/temples.service';
import type {
  CreateExpenseDto,
  ListExpensesQueryDto,
  UpdateExpenseDto,
} from '../dto/expense.dto';
import { ExpenseStatus } from '../expenses.enums';
import { Expense } from '../models/expense.model';
import { ExpenseCategory } from '../models/expense-category.model';
import { ExpenseCategoriesService } from './expense-categories.service';

const ENTITY = 'Expense';
/** Recorded when an administrator removes an expense without saying why. */
const DEFAULT_REMOVAL_REASON = 'Removed by an administrator';

const INCLUDE: Includeable[] = [
  {
    model: ExpenseCategory,
    as: 'category',
    attributes: ['id', 'code', 'name'],
  },
  { model: Temple, as: 'temple', attributes: ['id', 'name'] },
  { model: LegacyProject, as: 'legacyProject', attributes: ['id', 'name'] },
];

function ruleViolation(message: string): AppException {
  return new AppException(
    HttpStatus.UNPROCESSABLE_ENTITY,
    ErrorCode.BusinessRuleViolation,
    message,
  );
}

/**
 * Expenses paid from the common pool. expenses.manage records, edits and
 * removes them; a recorded expense counts at once, with no approval step.
 * Removing one marks it VOIDED: it is shown nowhere and never counted, and the
 * financial record stays. Every step is audited.
 */
@Injectable()
export class ExpensesService {
  constructor(
    @InjectModel(Expense) private readonly expenseModel: typeof Expense,
    private readonly categories: ExpenseCategoriesService,
    private readonly temples: TemplesService,
    private readonly numbers: DocumentNumberService,
    private readonly transactions: TransactionManager,
    private readonly audit: AuditService,
    @Inject(organisationConfig.KEY)
    private readonly organisation: OrganisationConfig,
  ) {}

  async list(query: ListExpensesQueryDto): Promise<PaginatedResult<Expense>> {
    const where: WhereOptions<Expense> = { status: ExpenseStatus.Recorded };
    if (query.expenseCategoryId)
      where.expenseCategoryId = query.expenseCategoryId;
    if (query.templeId) where.templeId = query.templeId;
    const dates = rangeWhere(query.dateFrom, query.dateTo);
    if (dates) where.expenseDate = dates;
    const { rows, count } = await this.expenseModel.findAndCountAll({
      where: andWhere<Expense>(
        where,
        searchWhere<Expense>(['title', 'expenseNumber'], query.search),
      ),
      include: INCLUDE,
      offset: query.offset,
      limit: query.limit,
      order: [
        [query.sortBy, query.sortOrder],
        ['createdAt', 'DESC'],
        ['id', 'ASC'],
      ],
      distinct: true,
    });
    return PaginatedResult.of(rows, count, query.page, query.limit);
  }

  async get(id: string, transaction?: Transaction): Promise<Expense> {
    const expense = await this.expenseModel.findOne({
      where: { id, status: ExpenseStatus.Recorded },
      include: INCLUDE,
      transaction,
    });
    if (!expense) throw this.notFound();
    return expense;
  }

  async create(
    dto: CreateExpenseDto,
    actor: AuthenticatedUser,
  ): Promise<Expense> {
    const currency = this.organisation.currency;
    this.assertDateNotInFuture(dto.expenseDate);
    const id = await this.transactions.run(async (transaction) => {
      await this.categories.assertUsable(dto.expenseCategoryId, transaction);
      if (dto.templeId)
        await this.temples.assertExists(dto.templeId, transaction);
      const expenseNumber = await this.numbers.next(
        DocumentNumberType.Expense,
        transaction,
      );
      const expense = await this.expenseModel.create(
        {
          expenseNumber,
          expenseCategoryId: dto.expenseCategoryId,
          templeId: dto.templeId ?? null,
          title: dto.title,
          amount: normalizeMoney(dto.amount),
          currency,
          expenseDate: dto.expenseDate,
          status: ExpenseStatus.Recorded,
          isPublic: dto.isPublic ?? false,
          createdBy: actor.id,
          updatedBy: actor.id,
        },
        { transaction },
      );
      await this.audit.record(
        {
          action: 'expense.created',
          entityType: ENTITY,
          entityId: expense.id,
          changes: {
            expenseNumber,
            title: expense.title,
            amount: expense.amount,
            currency,
            isPublic: expense.isPublic,
          },
          actor,
        },
        transaction,
      );
      return expense.id;
    });
    return this.get(id);
  }

  async update(
    id: string,
    dto: UpdateExpenseDto,
    actor: AuthenticatedUser,
  ): Promise<Expense> {
    await this.transactions.run(async (transaction) => {
      const expense = await this.lock(id, transaction);
      const changes = pickDefined(dto);
      if (changes.amount !== undefined)
        changes.amount = normalizeMoney(changes.amount);
      if (changes.expenseDate !== undefined)
        this.assertDateNotInFuture(changes.expenseDate);
      if (
        changes.expenseCategoryId !== undefined &&
        changes.expenseCategoryId !== expense.expenseCategoryId
      ) {
        await this.categories.assertUsable(
          changes.expenseCategoryId,
          transaction,
        );
      }
      if (changes.templeId) {
        await this.temples.assertExists(changes.templeId, transaction);
      }
      const diff = diffFields(expense.get({ plain: true }), changes);
      if (Object.keys(diff).length === 0) return;
      expense.set({ ...changes, updatedBy: actor.id });
      await expense.save({ transaction });
      await this.audit.record(
        {
          action: 'expense.updated',
          entityType: ENTITY,
          entityId: id,
          changes: diff,
          actor,
        },
        transaction,
      );
    });
    return this.get(id);
  }

  /** Takes an expense out of every list and total; the record stays, VOIDED. */
  async remove(
    id: string,
    reason: string | undefined,
    actor: AuthenticatedUser,
  ): Promise<void> {
    await this.transactions.run(async (transaction) => {
      const expense = await this.lock(id, transaction);
      expense.set({
        status: ExpenseStatus.Voided,
        isPublic: false,
        voidedBy: actor.id,
        voidedAt: new Date(),
        voidReason: reason ?? DEFAULT_REMOVAL_REASON,
        updatedBy: actor.id,
      });
      await expense.save({ transaction });
      await this.audit.record(
        {
          action: 'expense.removed',
          entityType: ENTITY,
          entityId: id,
          changes: {
            status: { from: ExpenseStatus.Recorded, to: ExpenseStatus.Voided },
          },
          metadata: { amount: expense.amount, reason: expense.voidReason },
          actor,
        },
        transaction,
      );
    });
  }

  // --- helpers ------------------------------------------------------------------

  private async lock(id: string, transaction: Transaction): Promise<Expense> {
    const expense = await this.expenseModel.findOne({
      where: { id, status: ExpenseStatus.Recorded },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!expense) throw this.notFound();
    return expense;
  }

  private assertDateNotInFuture(expenseDate: string): void {
    if (
      expenseDate > dateOnlyInTimeZone(new Date(), this.organisation.timezone)
    ) {
      throw ruleViolation('expenseDate cannot be in the future');
    }
  }

  private notFound(): ResourceNotFoundException {
    return new ResourceNotFoundException('Expense not found');
  }
}
