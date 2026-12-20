import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import type { Transaction, WhereOptions } from 'sequelize';

import { ErrorCode } from '../../common/constants/error-codes';
import {
  AppException,
  ResourceNotFoundException,
} from '../../common/exceptions/app.exception';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { diffFields, pickDefined } from '../../common/utils/object.util';
import { PaginatedResult } from '../../common/utils/pagination.util';
import { TransactionManager } from '../../database/transaction.manager';
import { AuditService } from '../audit/services/audit.service';
import type { MediaUrl } from '../media/media.types';
import { Media } from '../media/models/media.model';
import { MediaService, PUBLIC_IMAGE } from '../media/services/media.service';
import type {
  CreateHomeSlideDto,
  ListHomeSlidesQueryDto,
  UpdateHomeSlideDto,
} from './dto/home-slide.dto';
import { HomeSlidePlacement } from './home.enums';
import { HomeSlide } from './models/home-slide.model';

const ENTITY = 'HomeSlide';

const INCLUDE = [
  {
    model: Media,
    as: 'image',
    attributes: ['id', 'storageKey', 'altText'],
  },
];

/** How many slides of one placement the website shows at most. */
export const MAX_PUBLIC_SLIDES = 12;

/**
 * Homepage hero slides and "About" photographs. Staff with content.manage
 * create and edit them; content.read lists them. Every change is audited.
 * Nothing is seeded: with no active slides the website shows its own default.
 */
@Injectable()
export class HomeSlidesService {
  constructor(
    @InjectModel(HomeSlide) private readonly slideModel: typeof HomeSlide,
    private readonly media: MediaService,
    private readonly transactions: TransactionManager,
    private readonly audit: AuditService,
  ) {}

  get mediaUrl(): MediaUrl {
    return this.media.urlOf;
  }

  /** Active slides of a placement, in display order. */
  listActive(placement: HomeSlidePlacement): Promise<HomeSlide[]> {
    return this.slideModel.findAll({
      where: { placement, isActive: true },
      include: INCLUDE,
      order: [
        ['displayOrder', 'ASC'],
        ['createdAt', 'ASC'],
        ['id', 'ASC'],
      ],
      limit: MAX_PUBLIC_SLIDES,
    });
  }

  async list(
    query: ListHomeSlidesQueryDto,
  ): Promise<PaginatedResult<HomeSlide>> {
    const where: WhereOptions<HomeSlide> = {};
    if (query.placement) where.placement = query.placement;
    if (query.isActive !== undefined) where.isActive = query.isActive;
    const { rows, count } = await this.slideModel.findAndCountAll({
      where,
      include: INCLUDE,
      order: [
        ['placement', 'ASC'],
        ['displayOrder', 'ASC'],
        ['createdAt', 'ASC'],
        ['id', 'ASC'],
      ],
      offset: query.offset,
      limit: query.limit,
    });
    return PaginatedResult.of(rows, count, query.page, query.limit);
  }

  async get(id: string): Promise<HomeSlide> {
    const row = await this.slideModel.findByPk(id, { include: INCLUDE });
    if (!row) throw this.notFound();
    return row;
  }

  async create(
    dto: CreateHomeSlideDto,
    actor: AuthenticatedUser,
  ): Promise<HomeSlide> {
    assertCtaPair(dto.ctaLabel ?? null, dto.ctaLink ?? null);
    const id = await this.transactions.run(async (transaction) => {
      await this.media.assertUsable(
        dto.imageMediaId,
        PUBLIC_IMAGE,
        transaction,
      );
      const row = await this.slideModel.create(
        {
          placement: dto.placement ?? HomeSlidePlacement.Hero,
          eyebrow: dto.eyebrow ?? null,
          title: dto.title,
          description: dto.description ?? null,
          imageMediaId: dto.imageMediaId ?? null,
          ctaLabel: dto.ctaLabel ?? null,
          ctaLink: dto.ctaLink ?? null,
          displayOrder: dto.displayOrder ?? 0,
          isActive: dto.isActive ?? true,
        },
        { transaction },
      );
      await this.record('home_slide.created', row.id, actor, transaction, {
        placement: row.placement,
        title: row.title,
        isActive: row.isActive,
      });
      return row.id;
    });
    return this.get(id);
  }

  async update(
    id: string,
    dto: UpdateHomeSlideDto,
    actor: AuthenticatedUser,
  ): Promise<HomeSlide> {
    await this.transactions.run(async (transaction) => {
      const row = await this.lock(id, transaction);
      const changes: Partial<HomeSlide> = pickDefined(dto);
      if (changes.imageMediaId)
        await this.media.assertUsable(
          changes.imageMediaId,
          PUBLIC_IMAGE,
          transaction,
        );
      assertCtaPair(
        changes.ctaLabel === undefined ? row.ctaLabel : changes.ctaLabel,
        changes.ctaLink === undefined ? row.ctaLink : changes.ctaLink,
      );
      const diff = diffFields(row.get({ plain: true }), changes);
      if (Object.keys(diff).length === 0) return;
      row.set(changes);
      await row.save({ transaction });
      await this.record('home_slide.updated', id, actor, transaction, diff);
    });
    return this.get(id);
  }

  async delete(id: string, actor: AuthenticatedUser): Promise<void> {
    await this.transactions.run(async (transaction) => {
      const row = await this.lock(id, transaction);
      await row.destroy({ transaction });
      await this.record('home_slide.deleted', id, actor, transaction, {
        placement: row.placement,
        title: row.title,
      });
    });
  }

  private async record(
    action: string,
    entityId: string,
    actor: AuthenticatedUser,
    transaction: Transaction,
    changes: Record<string, unknown>,
  ): Promise<void> {
    await this.audit.record(
      { action, entityType: ENTITY, entityId, changes, actor },
      transaction,
    );
  }

  private async lock(id: string, transaction: Transaction): Promise<HomeSlide> {
    const row = await this.slideModel.findByPk(id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!row) throw this.notFound();
    return row;
  }

  private notFound(): ResourceNotFoundException {
    return new ResourceNotFoundException('Home slide not found');
  }
}

/** A button needs both its text and its link. */
function assertCtaPair(
  label: string | null | undefined,
  link: string | null | undefined,
): void {
  if (!label !== !link) {
    throw new AppException(
      HttpStatus.UNPROCESSABLE_ENTITY,
      ErrorCode.BusinessRuleViolation,
      'Give both ctaLabel and ctaLink for a button, or neither',
    );
  }
}
