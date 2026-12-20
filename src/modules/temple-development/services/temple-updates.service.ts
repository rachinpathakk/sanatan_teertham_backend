import { PUBLIC_IMAGE_OR_VIDEO } from '../../media/services/media.service';
import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import type {
  Includeable,
  OrderItem,
  Transaction,
  WhereOptions,
} from 'sequelize';

import { PublicationStatus } from '../../../common/enums/publication-status.enum';
import { ResourceNotFoundException } from '../../../common/exceptions/app.exception';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { dateOnlyInTimeZone } from '../../../common/utils/date.util';
import { plainFields } from '../../../common/utils/dto.util';
import { diffFields, pickDefined } from '../../../common/utils/object.util';
import { PaginatedResult } from '../../../common/utils/pagination.util';
import {
  organisationConfig,
  type OrganisationConfig,
} from '../../../config/organisation.config';
import { TransactionManager } from '../../../database/transaction.manager';
import { AuditService } from '../../audit/services/audit.service';
import { Media } from '../../media/models/media.model';
import { MediaService } from '../../media/services/media.service';
import type {
  CreateTempleUpdateDto,
  ListTempleUpdatesQueryDto,
  PublicListTempleUpdatesQueryDto,
  SetUpdateMediaDto,
  UpdateTempleUpdateDto,
} from '../dto/temple-development.dto';
import { TempleMilestone } from '../models/temple-milestone.model';
import { TempleUpdate } from '../models/temple-update.model';
import { TempleUpdateMedia } from '../models/temple-update-media.model';
import { assertNotInFuture, ruleViolation } from '../temple-development.rules';
import { TemplesService } from '../../temples/services/temples.service';

const ENTITY = 'Temple';

const MEDIA_INCLUDE: Includeable = {
  model: TempleUpdateMedia,
  required: false,
  include: [
    {
      model: Media,
      attributes: [
        'id',
        'storageKey',
        'altText',
        'kind',
        'contentType',
        'title',
      ],
    },
  ],
};

const MILESTONE_INCLUDE: Includeable = {
  model: TempleMilestone,
  attributes: ['id', 'name', 'isPublic'],
  required: false,
};

// By association alias: sequelize-typescript aliases every association with its property name.
const MEDIA_ORDER: OrderItem = ['mediaItems', 'displayOrder', 'ASC'];

/**
 * Progress updates on a temple's development (documentation, construction,
 * renovation, financial, facility or general), optionally about one of its
 * milestones, with photos and videos. An update is public once created.
 */
@Injectable()
export class TempleUpdatesService {
  constructor(
    @InjectModel(TempleUpdate)
    private readonly updateModel: typeof TempleUpdate,
    @InjectModel(TempleUpdateMedia)
    private readonly updateMediaModel: typeof TempleUpdateMedia,
    @InjectModel(TempleMilestone)
    private readonly milestoneModel: typeof TempleMilestone,
    private readonly temples: TemplesService,
    private readonly media: MediaService,
    private readonly transactions: TransactionManager,
    private readonly audit: AuditService,
    @Inject(organisationConfig.KEY)
    private readonly organisation: OrganisationConfig,
  ) {}

  get mediaUrl(): MediaService['urlOf'] {
    return this.media.urlOf;
  }

  async list(
    templeId: string,
    query: ListTempleUpdatesQueryDto,
  ): Promise<PaginatedResult<TempleUpdate>> {
    await this.temples.assertFound(templeId);
    const where: WhereOptions<TempleUpdate> = { templeId };
    if (query.publicationStatus)
      where.publicationStatus = query.publicationStatus;
    if (query.category) where.category = query.category;
    if (query.milestoneId) where.milestoneId = query.milestoneId;
    return this.findPage(where, query);
  }

  /** Published updates of a published temple (by slug). */
  async listPublished(
    slug: string,
    query: PublicListTempleUpdatesQueryDto,
  ): Promise<PaginatedResult<TempleUpdate>> {
    const templeId = await this.temples.getPublishedId(slug);
    return this.listPublishedOf(templeId, query);
  }

  /** Published updates of a temple already known to be published. */
  listPublishedOf(
    templeId: string,
    query: PublicListTempleUpdatesQueryDto,
  ): Promise<PaginatedResult<TempleUpdate>> {
    const where: WhereOptions<TempleUpdate> = {
      templeId,
      publicationStatus: PublicationStatus.Published,
    };
    if (query.category) where.category = query.category;
    if (query.milestoneId) where.milestoneId = query.milestoneId;
    return this.findPage(where, query);
  }

  async get(
    templeId: string,
    updateId: string,
    transaction?: Transaction,
  ): Promise<TempleUpdate> {
    const update = await this.updateModel.findOne({
      where: { id: updateId, templeId },
      include: [MEDIA_INCLUDE, MILESTONE_INCLUDE],
      order: [MEDIA_ORDER],
      transaction,
    });
    if (!update) throw this.notFound();
    return update;
  }

  async create(
    templeId: string,
    dto: CreateTempleUpdateDto,
    actor: AuthenticatedUser,
  ): Promise<TempleUpdate> {
    assertNotInFuture(dto.updateDate, this.today(), 'updateDate');
    const id = await this.transactions.run(async (transaction) => {
      await this.temples.assertFound(templeId, transaction);
      await this.assertMilestone(templeId, dto.milestoneId, transaction);
      const update = await this.updateModel.create(
        {
          ...plainFields(dto),
          templeId,
          publicationStatus: PublicationStatus.Published,
          publishedAt: new Date(),
          createdBy: actor.id,
          updatedBy: actor.id,
        },
        { transaction },
      );
      await this.audit.record(
        {
          action: 'temple.update_created',
          entityType: ENTITY,
          entityId: templeId,
          changes: {
            title: update.title,
            updateDate: update.updateDate,
            category: update.category,
            milestoneId: update.milestoneId ?? null,
          },
          metadata: { templeUpdateId: update.id },
          actor,
        },
        transaction,
      );
      return update.id;
    });
    return this.get(templeId, id);
  }

  async update(
    templeId: string,
    updateId: string,
    dto: UpdateTempleUpdateDto,
    actor: AuthenticatedUser,
  ): Promise<TempleUpdate> {
    assertNotInFuture(dto.updateDate, this.today(), 'updateDate');
    await this.transactions.run(async (transaction) => {
      const update = await this.lock(templeId, updateId, transaction);
      const changes = pickDefined(dto);
      if (changes.milestoneId)
        await this.assertMilestone(templeId, changes.milestoneId, transaction);
      const diff = diffFields(update.get({ plain: true }), changes);
      if (Object.keys(diff).length === 0) return;
      update.set({ ...changes, updatedBy: actor.id });
      await update.save({ transaction });
      await this.audit.record(
        {
          action: 'temple.update_updated',
          entityType: ENTITY,
          entityId: templeId,
          changes: diff,
          metadata: { templeUpdateId: updateId },
          actor,
        },
        transaction,
      );
    });
    return this.get(templeId, updateId);
  }

  /** Shows an update hidden by an earlier version. A no-op when it is public. */
  async restore(
    templeId: string,
    updateId: string,
    actor: AuthenticatedUser,
  ): Promise<TempleUpdate> {
    await this.transactions.run(async (transaction) => {
      const update = await this.lock(templeId, updateId, transaction);
      const from = update.publicationStatus;
      if (from === PublicationStatus.Published) return;
      update.set({
        publicationStatus: PublicationStatus.Published,
        publishedAt: update.publishedAt ?? new Date(),
        updatedBy: actor.id,
      });
      await update.save({ transaction });
      await this.audit.record(
        {
          action: 'temple.update_restored',
          entityType: ENTITY,
          entityId: templeId,
          changes: {
            publicationStatus: { from, to: PublicationStatus.Published },
          },
          metadata: { templeUpdateId: updateId },
          actor,
        },
        transaction,
      );
    });
    return this.get(templeId, updateId);
  }

  /** Deletes the update; its photos stay in the media library. */
  async delete(
    templeId: string,
    updateId: string,
    actor: AuthenticatedUser,
  ): Promise<void> {
    await this.transactions.run(async (transaction) => {
      const update = await this.lock(templeId, updateId, transaction);
      await update.destroy({ transaction });
      await this.audit.record(
        {
          action: 'temple.update_deleted',
          entityType: ENTITY,
          entityId: templeId,
          changes: { title: update.title, updateDate: update.updateDate },
          metadata: { templeUpdateId: updateId },
          actor,
        },
        transaction,
      );
    });
  }

  /** Replaces the update's photos and videos (public library files only), in the given order. */
  async setMedia(
    templeId: string,
    updateId: string,
    dto: SetUpdateMediaDto,
    actor: AuthenticatedUser,
  ): Promise<TempleUpdate> {
    await this.transactions.run(async (transaction) => {
      await this.lock(templeId, updateId, transaction);
      for (const item of dto.items) {
        await this.media.assertUsable(
          item.mediaId,
          PUBLIC_IMAGE_OR_VIDEO,
          transaction,
        );
      }
      const before = await this.updateMediaModel.findAll({
        where: { templeUpdateId: updateId },
        attributes: ['mediaId'],
        order: [['displayOrder', 'ASC']],
        transaction,
      });
      await this.updateMediaModel.destroy({
        where: { templeUpdateId: updateId },
        transaction,
      });
      await this.updateMediaModel.bulkCreate(
        dto.items.map((item, index) => ({
          templeUpdateId: updateId,
          mediaId: item.mediaId,
          caption: item.caption ?? null,
          displayOrder: index,
        })),
        { transaction },
      );
      await this.audit.record(
        {
          action: 'temple.update_media_changed',
          entityType: ENTITY,
          entityId: templeId,
          changes: {
            media: {
              from: before.map((row) => row.mediaId),
              to: dto.items.map((item) => item.mediaId),
            },
          },
          metadata: { templeUpdateId: updateId },
          actor,
        },
        transaction,
      );
    });
    return this.get(templeId, updateId);
  }

  // --- helpers -----------------------------------------------------------------

  private async findPage(
    where: WhereOptions<TempleUpdate>,
    query: ListTempleUpdatesQueryDto,
  ): Promise<PaginatedResult<TempleUpdate>> {
    const { rows, count } = await this.updateModel.findAndCountAll({
      where,
      include: [MEDIA_INCLUDE, MILESTONE_INCLUDE],
      distinct: true,
      offset: query.offset,
      limit: query.limit,
      order: [
        ['updateDate', query.sortOrder],
        ['createdAt', query.sortOrder],
        ['id', 'ASC'],
        MEDIA_ORDER,
      ],
    });
    return PaginatedResult.of(rows, count, query.page, query.limit);
  }

  private async lock(
    templeId: string,
    updateId: string,
    transaction: Transaction,
  ): Promise<TempleUpdate> {
    const update = await this.updateModel.findOne({
      where: { id: updateId, templeId },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!update) throw this.notFound();
    return update;
  }

  private async assertMilestone(
    templeId: string,
    milestoneId: string | null | undefined,
    transaction: Transaction,
  ): Promise<void> {
    if (!milestoneId) return;
    if (
      (await this.milestoneModel.count({
        where: { id: milestoneId, templeId },
        transaction,
      })) === 0
    ) {
      throw ruleViolation(
        `Milestone ${milestoneId} does not belong to this temple`,
      );
    }
  }

  private today(): string {
    return dateOnlyInTimeZone(new Date(), this.organisation.timezone);
  }

  private notFound(): ResourceNotFoundException {
    return new ResourceNotFoundException('Temple update not found');
  }
}
