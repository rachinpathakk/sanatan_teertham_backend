import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { UniqueConstraintError, type Transaction } from 'sequelize';

import { ErrorCode } from '../../../common/constants/error-codes';
import {
  ResourceConflictException,
  ResourceNotFoundException,
} from '../../../common/exceptions/app.exception';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { diffFields, pickDefined } from '../../../common/utils/object.util';
import {
  assertSlugAvailable,
  generateUniqueSlug,
  slugConflict,
} from '../../../database/slug.helper';
import { TransactionManager } from '../../../database/transaction.manager';
import { AuditService } from '../../audit/services/audit.service';
import type { CreateCategoryDto, UpdateCategoryDto } from '../dto/content.dto';
import { Category } from '../models/category.model';

const ENTITY = 'Category';

/** Article categories. Deleting one only removes its links to articles. */
@Injectable()
export class CategoriesService {
  constructor(
    @InjectModel(Category) private readonly categoryModel: typeof Category,
    private readonly transactions: TransactionManager,
    private readonly audit: AuditService,
  ) {}

  list(): Promise<Category[]> {
    return this.categoryModel.findAll({
      order: [
        ['displayOrder', 'ASC'],
        ['name', 'ASC'],
      ],
    });
  }

  async get(id: string): Promise<Category> {
    const category = await this.categoryModel.findByPk(id);
    if (!category) throw new ResourceNotFoundException('Category not found');
    return category;
  }

  /** 404 unless every id is an existing category. */
  async assertExist(ids: string[], transaction: Transaction): Promise<void> {
    const unique = [...new Set(ids)];
    if (
      (await this.categoryModel.count({
        where: { id: unique },
        transaction,
      })) !== unique.length
    ) {
      throw new ResourceNotFoundException(
        'One or more categories do not exist',
        ErrorCode.NotFound,
      );
    }
  }

  async create(
    dto: CreateCategoryDto,
    actor: AuthenticatedUser,
  ): Promise<Category> {
    try {
      return await this.transactions.run(async (transaction) => {
        const slug = dto.slug
          ? (await assertSlugAvailable(
              this.categoryModel,
              dto.slug,
              transaction,
            ),
            dto.slug)
          : await generateUniqueSlug(this.categoryModel, dto.name, transaction);
        const category = await this.categoryModel.create(
          {
            name: dto.name,
            slug,
            description: dto.description ?? null,
            displayOrder: dto.displayOrder ?? 0,
          },
          { transaction },
        );
        await this.audit.record(
          {
            action: 'category.created',
            entityType: ENTITY,
            entityId: category.id,
            changes: { name: category.name, slug },
            actor,
          },
          transaction,
        );
        return category;
      });
    } catch (error) {
      throw this.translateUniqueError(error, dto.slug);
    }
  }

  async update(
    id: string,
    dto: UpdateCategoryDto,
    actor: AuthenticatedUser,
  ): Promise<Category> {
    try {
      await this.transactions.run(async (transaction) => {
        const category = await this.categoryModel.findByPk(id, {
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        if (!category)
          throw new ResourceNotFoundException('Category not found');
        const changes = pickDefined(dto);
        if (changes.slug && changes.slug !== category.slug) {
          await assertSlugAvailable(
            this.categoryModel,
            changes.slug,
            transaction,
            id,
          );
        }
        const diff = diffFields(category.get({ plain: true }), changes);
        if (Object.keys(diff).length === 0) return;
        category.set(changes);
        await category.save({ transaction });
        await this.audit.record(
          {
            action: 'category.updated',
            entityType: ENTITY,
            entityId: id,
            changes: diff,
            actor,
          },
          transaction,
        );
      });
    } catch (error) {
      throw this.translateUniqueError(error, dto.slug);
    }
    return this.get(id);
  }

  async delete(id: string, actor: AuthenticatedUser): Promise<void> {
    await this.transactions.run(async (transaction) => {
      const category = await this.categoryModel.findByPk(id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!category) throw new ResourceNotFoundException('Category not found');
      await category.destroy({ transaction });
      await this.audit.record(
        {
          action: 'category.deleted',
          entityType: ENTITY,
          entityId: id,
          changes: { name: category.name },
          actor,
        },
        transaction,
      );
    });
  }

  private translateUniqueError(
    error: unknown,
    slug: string | undefined,
  ): unknown {
    if (error instanceof UniqueConstraintError) {
      if (error.errors.some((item) => item.path === 'slug'))
        return slugConflict(slug ?? '');
      return new ResourceConflictException(
        'A category with this name already exists',
        ErrorCode.Conflict,
      );
    }
    return error;
  }
}
