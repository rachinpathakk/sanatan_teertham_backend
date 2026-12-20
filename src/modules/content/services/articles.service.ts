import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import {
  Op,
  type Includeable,
  type Transaction,
  type WhereOptions,
} from 'sequelize';

import { ErrorCode } from '../../../common/constants/error-codes';
import { PublicationStatus } from '../../../common/enums/publication-status.enum';
import {
  AppException,
  ResourceNotFoundException,
} from '../../../common/exceptions/app.exception';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { diffFields, pickDefined } from '../../../common/utils/object.util';
import { PaginatedResult } from '../../../common/utils/pagination.util';
import { andWhere, searchWhere } from '../../../common/utils/query.util';
import { generateUniqueSlug } from '../../../database/slug.helper';
import { TransactionManager } from '../../../database/transaction.manager';
import { AuditService } from '../../audit/services/audit.service';
import type { MediaUrl } from '../../media/media.types';
import { Media } from '../../media/models/media.model';
import { MediaService, PUBLIC_IMAGE } from '../../media/services/media.service';
import type {
  CreateArticleDto,
  ListArticlesQueryDto,
  PublicListArticlesQueryDto,
  UpdateArticleDto,
} from '../dto/content.dto';
import { Article } from '../models/article.model';
import { ArticleCategory } from '../models/article-category.model';
import { Category } from '../models/category.model';
import { CategoriesService } from './categories.service';

const ENTITY = 'Article';

/** Only Insights & Stories: the former news articles are announcements now. */
const SECTION = 'INSIGHT';

const INCLUDE: Includeable[] = [
  { model: Media, as: 'featuredImage', attributes: ['id', 'storageKey'] },
  { model: Media, as: 'authorImage', attributes: ['id', 'storageKey'] },
  { model: Category, as: 'categories', through: { attributes: [] } },
];

/**
 * Insights & Stories (content.manage). An article is public once created; there
 * are no drafts. ARCHIVED articles are hidden ones of earlier versions, which
 * content.publish can restore.
 */
@Injectable()
export class ArticlesService {
  constructor(
    @InjectModel(Article) private readonly articleModel: typeof Article,
    @InjectModel(ArticleCategory)
    private readonly linkModel: typeof ArticleCategory,
    @InjectModel(Category) private readonly categoryModel: typeof Category,
    private readonly categories: CategoriesService,
    private readonly media: MediaService,
    private readonly transactions: TransactionManager,
    private readonly audit: AuditService,
  ) {}

  get mediaUrl(): MediaUrl {
    return this.media.urlOf;
  }

  async list(query: ListArticlesQueryDto): Promise<PaginatedResult<Article>> {
    const where: WhereOptions<Article> = { section: SECTION };
    if (query.status) where.status = query.status;
    return this.findPage(where, query, query.category, [
      [query.sortBy, `${query.sortOrder} NULLS LAST`],
      ['id', 'ASC'],
    ]);
  }

  async listPublic(
    query: PublicListArticlesQueryDto,
  ): Promise<PaginatedResult<Article>> {
    const where: WhereOptions<Article> = {
      status: PublicationStatus.Published,
      section: SECTION,
    };
    if (query.exclude) where.slug = { [Op.ne]: query.exclude };
    return this.findPage(where, query, query.category, [
      ['publishedAt', 'DESC'],
      ['id', 'ASC'],
    ]);
  }

  /** The newest articles, for the homepage. */
  async highlights(limit: number): Promise<Article[]> {
    return this.articleModel.findAll({
      where: { status: PublicationStatus.Published, section: SECTION },
      include: INCLUDE,
      order: [
        ['publishedAt', 'DESC NULLS LAST'],
        ['id', 'ASC'],
      ],
      limit,
    });
  }

  async get(id: string, transaction?: Transaction): Promise<Article> {
    const article = await this.articleModel.findOne({
      where: { id, section: SECTION },
      include: INCLUDE,
      transaction,
    });
    if (!article) throw this.notFound();
    return article;
  }

  async getPublicBySlug(slug: string): Promise<Article> {
    const article = await this.articleModel.findOne({
      where: { slug, status: PublicationStatus.Published, section: SECTION },
      include: INCLUDE,
    });
    if (!article) throw this.notFound();
    return article;
  }

  async create(
    dto: CreateArticleDto,
    actor: AuthenticatedUser,
  ): Promise<Article> {
    const publishedAt = this.publicationDate(dto.publishedAt) ?? new Date();
    const id = await this.transactions.run(async (transaction) => {
      await this.media.assertUsable(
        dto.featuredImageMediaId,
        PUBLIC_IMAGE,
        transaction,
      );
      await this.categories.assertExist([dto.categoryId], transaction);
      const article = await this.articleModel.create(
        {
          title: dto.title,
          slug: await generateUniqueSlug(
            this.articleModel,
            dto.title,
            transaction,
          ),
          authorName: dto.authorName || null,
          excerpt: dto.excerpt,
          content: dto.content,
          featuredImageMediaId: dto.featuredImageMediaId ?? null,
          status: PublicationStatus.Published,
          publishedAt,
          createdBy: actor.id,
          updatedBy: actor.id,
        },
        { transaction },
      );
      await this.replaceCategories(article.id, [dto.categoryId], transaction);
      await this.audit.record(
        {
          action: 'article.created',
          entityType: ENTITY,
          entityId: article.id,
          changes: { title: article.title, slug: article.slug },
          actor,
        },
        transaction,
      );
      return article.id;
    });
    return this.get(id);
  }

  async update(
    id: string,
    dto: UpdateArticleDto,
    actor: AuthenticatedUser,
  ): Promise<Article> {
    const publishedAt = this.publicationDate(dto.publishedAt);
    await this.transactions.run(async (transaction) => {
      const article = await this.lock(id, transaction);
      const { categoryId, publishedAt: _given, ...rest } = pickDefined(dto);
      const changes: Partial<Article> = {
        ...rest,
        ...(publishedAt ? { publishedAt } : {}),
      };
      if (changes.featuredImageMediaId)
        await this.media.assertUsable(
          changes.featuredImageMediaId,
          PUBLIC_IMAGE,
          transaction,
        );
      const diff: Record<string, unknown> = diffFields(
        article.get({ plain: true }),
        changes,
        { redact: ['content'] },
      );
      if (categoryId) {
        await this.categories.assertExist([categoryId], transaction);
        await this.replaceCategories(id, [categoryId], transaction);
        diff.categoryId = { to: categoryId };
      }
      if (Object.keys(diff).length === 0) return;
      article.set({ ...changes, updatedBy: actor.id });
      await article.save({ transaction });
      await this.audit.record(
        {
          action: 'article.updated',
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

  /** Shows an article hidden by an earlier version. A no-op when it is public. */
  async restore(id: string, actor: AuthenticatedUser): Promise<Article> {
    await this.transactions.run(async (transaction) => {
      const article = await this.lock(id, transaction);
      const from = article.status;
      if (from === PublicationStatus.Published) return;
      article.set({
        status: PublicationStatus.Published,
        publishedAt: article.publishedAt ?? new Date(),
        updatedBy: actor.id,
      });
      await article.save({ transaction });
      await this.audit.record(
        {
          action: 'article.restored',
          entityType: ENTITY,
          entityId: id,
          changes: { status: { from, to: PublicationStatus.Published } },
          actor,
        },
        transaction,
      );
    });
    return this.get(id);
  }

  async delete(id: string, actor: AuthenticatedUser): Promise<void> {
    await this.transactions.run(async (transaction) => {
      const article = await this.lock(id, transaction);
      await article.destroy({ transaction });
      await this.audit.record(
        {
          action: 'article.deleted',
          entityType: ENTITY,
          entityId: id,
          changes: { title: article.title },
          actor,
        },
        transaction,
      );
    });
  }

  /** The given date, refused when it is in the future: articles are public at once. */
  private publicationDate(value: string | undefined): Date | undefined {
    if (value === undefined) return undefined;
    const date = new Date(value);
    if (date > new Date())
      throw new AppException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        ErrorCode.BusinessRuleViolation,
        'publishedAt cannot be in the future',
      );
    return date;
  }

  // --- helpers ---------------------------------------------------------------------------

  private async findPage(
    where: WhereOptions<Article>,
    query: { search?: string; offset: number; limit: number; page: number },
    categorySlug: string | undefined,
    order: Array<[string, string]>,
  ): Promise<PaginatedResult<Article>> {
    if (categorySlug) {
      const category = await this.categoryModel.findOne({
        where: { slug: categorySlug },
        attributes: ['id'],
      });
      if (!category) return PaginatedResult.of([], 0, query.page, query.limit);
      const links = await this.linkModel.findAll({
        where: { categoryId: category.id },
        attributes: ['articleId'],
      });
      (where as Record<string, unknown>).id = {
        [Op.in]: links.map((link) => link.articleId),
      };
    }
    const { rows, count } = await this.articleModel.findAndCountAll({
      where: andWhere<Article>(
        where,
        searchWhere<Article>(['title', 'excerpt'], query.search),
      ),
      include: INCLUDE,
      offset: query.offset,
      limit: query.limit,
      order,
      distinct: true,
    });
    return PaginatedResult.of(rows, count, query.page, query.limit);
  }

  private async replaceCategories(
    articleId: string,
    categoryIds: string[],
    transaction: Transaction,
  ): Promise<void> {
    await this.linkModel.destroy({ where: { articleId }, transaction });
    const unique = [...new Set(categoryIds)];
    if (unique.length > 0) {
      await this.linkModel.bulkCreate(
        unique.map((categoryId) => ({ articleId, categoryId })),
        { transaction },
      );
    }
  }

  private async lock(id: string, transaction: Transaction): Promise<Article> {
    const article = await this.articleModel.findOne({
      where: { id, section: SECTION },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!article) throw this.notFound();
    return article;
  }

  private notFound(): ResourceNotFoundException {
    return new ResourceNotFoundException('Article not found');
  }
}
