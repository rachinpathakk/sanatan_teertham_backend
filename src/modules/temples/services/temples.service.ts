import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import {
  ForeignKeyConstraintError,
  Op,
  UniqueConstraintError,
  type Includeable,
  type Order,
  type Transaction,
  type WhereOptions,
} from 'sequelize';

import { ErrorCode } from '../../../common/constants/error-codes';
import { PublicationStatus } from '../../../common/enums/publication-status.enum';
import {
  AppException,
  ResourceConflictException,
  ResourceNotFoundException,
} from '../../../common/exceptions/app.exception';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { plainFields } from '../../../common/utils/dto.util';
import { diffFields, pickDefined } from '../../../common/utils/object.util';
import { PaginatedResult } from '../../../common/utils/pagination.util';
import {
  andWhere,
  escapeLike,
  searchWhere,
} from '../../../common/utils/query.util';
import {
  assertSlugAvailable,
  generateUniqueSlug,
  slugConflict,
} from '../../../database/slug.helper';
import { TransactionManager } from '../../../database/transaction.manager';
import {
  organisationConfig,
  type OrganisationConfig,
} from '../../../config/organisation.config';
import { dateOnlyInTimeZone } from '../../../common/utils/date.util';
import { AuditService } from '../../audit/services/audit.service';
import type { MediaUrl } from '../../media/media.types';
import { Media } from '../../media/models/media.model';
import { MediaService, PUBLIC_IMAGE } from '../../media/services/media.service';
import { TempleComponent } from '../../temple-development/models/temple-component.model';
import { TempleDesignPrinciple } from '../../temple-development/models/temple-design-principle.model';
import { TempleDesignPrincipleLink } from '../../temple-development/models/temple-design-principle-link.model';
import { TempleMilestone } from '../../temple-development/models/temple-milestone.model';
import { TempleUpdate } from '../../temple-development/models/temple-update.model';
import { DesignPrincipleStatus } from '../../temple-development/temple-development.enums';
import { User } from '../../users/models/user.model';
import type {
  CreateTempleDto,
  ListTemplesQueryDto,
  PublicListTemplesQueryDto,
  UpdateTempleDto,
} from '../dto/temple.dto';
import type { PublicTempleDevelopment } from '../dto/temple-response.dto';
import { Facility } from '../models/facility.model';
import { Temple } from '../models/temple.model';
import { TempleFacility } from '../models/temple-facility.model';
import { TemplePolicy } from '../models/temple-policy.model';
import { TempleSchedule } from '../models/temple-schedule.model';
import {
  DevelopmentStatus,
  FacilityAvailability,
  OperationalStatus,
  PolicyStatus,
  ScheduleStatus,
  TemplePhase,
  TempleView,
  UNDER_DEVELOPMENT_STATUSES,
} from '../temples.enums';
import { closureFields, statusExplanation } from './temple-status.rules';

const ENTITY = 'Temple';

export const MAIN_IMAGE_INCLUDE: Includeable = {
  model: Media,
  as: 'mainImage',
  attributes: ['id', 'storageKey'],
};

const DEVELOPMENT_MANAGER_INCLUDE: Includeable = {
  model: User,
  as: 'developmentManager',
  attributes: ['id', 'email', 'firstName', 'lastName'],
};

/** The conditions a public listing view stands for. */
export function viewWhere(view: TempleView): WhereOptions<Temple> {
  switch (view) {
    case TempleView.UnderDevelopment:
      return {
        developmentStatus: { [Op.in]: [...UNDER_DEVELOPMENT_STATUSES] },
      };
    case TempleView.Completed:
      return { developmentStatus: DevelopmentStatus.Completed };
    case TempleView.Open:
      return { operationalStatus: OperationalStatus.Open };
    case TempleView.TemporarilyClosed:
      return { operationalStatus: OperationalStatus.TemporarilyClosed };
  }
}

const PHASE_VIEW: Record<TemplePhase, TempleView> = {
  [TemplePhase.Upcoming]: TempleView.UnderDevelopment,
  [TemplePhase.Completed]: TempleView.Completed,
};

function coordinate(
  value: number | null | undefined,
): string | null | undefined {
  if (value === undefined) return undefined;
  return value === null ? null : String(value);
}

/**
 * Temples: the one record for a temple's whole life, from its
 * registration (once the trust owns its land) through construction and opening
 * to everyday visitor information.
 * This service holds the basic record, the listings and the public page; the
 * statuses are in TempleStatusService, the plan and budget in
 * TempleDevelopmentService, and the milestones, updates and scope in
 * the temple-development module. A temple is public as soon as it is created:
 * there are no drafts. Records archived by earlier versions stay hidden until
 * restored.
 */
@Injectable()
export class TemplesService {
  constructor(
    @InjectModel(Temple) private readonly templeModel: typeof Temple,
    private readonly media: MediaService,
    private readonly transactions: TransactionManager,
    private readonly audit: AuditService,
    @Inject(organisationConfig.KEY)
    private readonly organisation: OrganisationConfig,
  ) {}

  get mediaUrl(): MediaUrl {
    return this.media.urlOf;
  }

  // --- administration ---------------------------------------------------------

  async listAdmin(
    query: ListTemplesQueryDto,
  ): Promise<PaginatedResult<Temple>> {
    const where: WhereOptions<Temple> = {};
    if (query.publicationStatus)
      where.publicationStatus = query.publicationStatus;
    const direction = query.sortOrder === 'ASC' ? 'ASC' : 'DESC';
    return this.findPage(where, query, query.view, [
      [query.sortBy, `${direction} NULLS LAST`],
      ['id', direction],
    ]);
  }

  async getAdmin(id: string, transaction?: Transaction): Promise<Temple> {
    const temple = await this.templeModel.findByPk(id, {
      include: [MAIN_IMAGE_INCLUDE, DEVELOPMENT_MANAGER_INCLUDE],
      transaction,
    });
    if (!temple) throw this.notFound();
    return temple;
  }

  /** Throws 422 unless the temple exists (any publication status): for records that reference one. */
  async assertExists(id: string, transaction?: Transaction): Promise<void> {
    if ((await this.templeModel.count({ where: { id }, transaction })) === 0) {
      throw new AppException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        ErrorCode.NotFound,
        `Temple ${id} does not exist`,
      );
    }
  }

  /** Throws 404 unless the temple exists: for its own sub-resources. */
  async assertFound(id: string, transaction?: Transaction): Promise<void> {
    if ((await this.templeModel.count({ where: { id }, transaction })) === 0)
      throw this.notFound();
  }

  async create(
    dto: CreateTempleDto,
    actor: AuthenticatedUser,
  ): Promise<Temple> {
    this.assertCoordinates(dto.latitude, dto.longitude);
    const developmentStatus =
      dto.developmentStatus ?? DevelopmentStatus.LandPurchased;
    const operationalStatus =
      dto.operationalStatus ?? OperationalStatus.NotOpen;
    const closure = closureFields(operationalStatus, {
      closureReason: dto.closureReason ?? undefined,
      closedSince: dto.closedSince ?? undefined,
      expectedReopeningDate: dto.expectedReopeningDate ?? undefined,
    });
    const explanation = statusExplanation(
      developmentStatus,
      {
        description: dto.statusDescription,
        effectiveDate: dto.statusEffectiveDate,
        expectedDate: dto.statusExpectedDate,
      },
      dateOnlyInTimeZone(new Date(), this.organisation.timezone),
    );
    try {
      const id = await this.transactions.run(async (transaction) => {
        await this.media.assertUsable(
          dto.mainImageMediaId,
          PUBLIC_IMAGE,
          transaction,
        );
        const slug = dto.slug
          ? (await assertSlugAvailable(this.templeModel, dto.slug, transaction),
            dto.slug)
          : await generateUniqueSlug(this.templeModel, dto.name, transaction);
        const temple = await this.templeModel.create(
          {
            ...plainFields(dto),
            slug,
            latitude: coordinate(dto.latitude) ?? null,
            longitude: coordinate(dto.longitude) ?? null,
            developmentStatus,
            operationalStatus,
            ...closure,
            ...explanation,
            actualCompletionDate:
              developmentStatus === DevelopmentStatus.Completed
                ? explanation.statusEffectiveDate
                : null,
            // Public immediately: there is no draft stage for temples.
            publicationStatus: PublicationStatus.Published,
            publishedAt: new Date(),
            createdBy: actor.id,
            updatedBy: actor.id,
          },
          { transaction },
        );
        await this.audit.record(
          {
            action: 'temple.created',
            entityType: ENTITY,
            entityId: temple.id,
            changes: {
              name: temple.name,
              slug,
              developmentStatus,
              operationalStatus,
            },
            actor,
          },
          transaction,
        );
        return temple.id;
      });
      return this.getAdmin(id);
    } catch (error) {
      throw this.translateUniqueError(error, dto.slug);
    }
  }

  /** The basic record. Statuses, plan and budget have their own endpoints. */
  async update(
    id: string,
    dto: UpdateTempleDto,
    actor: AuthenticatedUser,
  ): Promise<Temple> {
    try {
      await this.transactions.run(async (transaction) => {
        const temple = await this.lock(id, transaction);
        const changes = pickDefined({
          ...plainFields(dto),
          latitude: coordinate(dto.latitude),
          longitude: coordinate(dto.longitude),
        });
        this.assertCoordinates(
          changes.latitude === undefined ? temple.latitude : changes.latitude,
          changes.longitude === undefined
            ? temple.longitude
            : changes.longitude,
        );
        if (changes.mainImageMediaId) {
          await this.media.assertUsable(
            changes.mainImageMediaId,
            PUBLIC_IMAGE,
            transaction,
          );
        }
        if (changes.slug && changes.slug !== temple.slug) {
          await assertSlugAvailable(
            this.templeModel,
            changes.slug,
            transaction,
            id,
          );
        }
        const diff = diffFields(temple.get({ plain: true }), changes);
        if (Object.keys(diff).length === 0) return;
        temple.set({ ...changes, updatedBy: actor.id });
        await temple.save({ transaction });
        await this.audit.record(
          {
            action: 'temple.updated',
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
    return this.getAdmin(id);
  }

  /**
   * Makes a temple archived by an earlier version public again. A no-op for temples that are already public.
   */
  async restore(id: string, actor: AuthenticatedUser): Promise<Temple> {
    await this.transactions.run(async (transaction) => {
      const temple = await this.lock(id, transaction);
      if (temple.publicationStatus === PublicationStatus.Published) return;
      const from = temple.publicationStatus;
      temple.set({
        publicationStatus: PublicationStatus.Published,
        publishedAt: temple.publishedAt ?? new Date(),
        updatedBy: actor.id,
      });
      await temple.save({ transaction });
      await this.audit.record(
        {
          action: 'temple.restored',
          entityType: ENTITY,
          entityId: id,
          changes: {
            publicationStatus: { from, to: PublicationStatus.Published },
          },
          actor,
        },
        transaction,
      );
    });
    return this.getAdmin(id);
  }

  /**
   * Permanent deletion (temples.delete, SUPER_ADMIN only by default). Only a
   * temple that nothing references (milestones, updates, expenses,
   * events, complaints, former projects) can be deleted; anything else should
   * be marked PERMANENTLY_CLOSED instead, which keeps its history.
   */
  async delete(id: string, actor: AuthenticatedUser): Promise<void> {
    try {
      await this.transactions.run(async (transaction) => {
        const temple = await this.lock(id, transaction);
        await temple.destroy({ transaction });
        await this.audit.record(
          {
            action: 'temple.deleted',
            entityType: ENTITY,
            entityId: id,
            changes: { name: temple.name, slug: temple.slug },
            actor,
          },
          transaction,
        );
      });
    } catch (error) {
      if (error instanceof ForeignKeyConstraintError) {
        throw new ResourceConflictException(
          'The temple has milestones, updates, expenses, events or other records; mark it PERMANENTLY_CLOSED instead',
          ErrorCode.ResourceInUse,
        );
      }
      throw error;
    }
  }

  /** Locks the temple row, so that two changes cannot race. */
  async lock(id: string, transaction: Transaction): Promise<Temple> {
    const temple = await this.templeModel.findByPk(id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!temple) throw this.notFound();
    return temple;
  }

  // --- public ------------------------------------------------------------------

  listPublic(
    query: PublicListTemplesQueryDto,
  ): Promise<PaginatedResult<Temple>> {
    const view = query.view ?? (query.phase && PHASE_VIEW[query.phase]);
    return this.findPage(
      { publicationStatus: PublicationStatus.Published },
      query,
      view || undefined,
      [
        ['name', query.sortOrder],
        ['id', 'ASC'],
      ],
    );
  }

  /**
   * Up to `limit` published temples in the given development stages, for the
   * homepage sliders: by display order, then the newest first.
   */
  listPublicInDevelopmentStatuses(
    statuses: readonly DevelopmentStatus[],
    limit: number,
  ): Promise<Temple[]> {
    return this.templeModel.findAll({
      where: {
        publicationStatus: PublicationStatus.Published,
        developmentStatus: { [Op.in]: [...statuses] },
      },
      include: [MAIN_IMAGE_INCLUDE],
      order: [
        ['displayOrder', 'ASC'],
        ['createdAt', 'DESC'],
        ['id', 'ASC'],
      ],
      limit,
    });
  }

  /** Published temples counted per development stage and visitor status. */
  async countPublicByStatus(): Promise<
    Array<{
      developmentStatus: DevelopmentStatus;
      operationalStatus: OperationalStatus;
      count: number;
    }>
  > {
    const rows = (await this.templeModel.findAll({
      attributes: [
        'developmentStatus',
        'operationalStatus',
        [this.templeModel.sequelize!.fn('COUNT', '*'), 'count'],
      ],
      where: { publicationStatus: PublicationStatus.Published },
      group: ['developmentStatus', 'operationalStatus'],
      raw: true,
    })) as unknown as Array<{
      developmentStatus: DevelopmentStatus;
      operationalStatus: OperationalStatus;
      count: string;
    }>;
    return rows.map((row) => ({ ...row, count: Number(row.count) }));
  }

  /**
   * A published temple with its visitor information (facilities, ACTIVE
   * policies and schedules) and its public development journey (public
   * milestones and scope, ACTIVE design principles, the latest
   * reported progress).
   */
  async getPublicBySlug(
    slug: string,
  ): Promise<{ temple: Temple; development: PublicTempleDevelopment }> {
    // The has-many parts are loaded in separate queries: one join over all of
    // them would multiply rows, and with LIMIT 1 Sequelize would filter the
    // temple by its filtered includes.
    const temple = await this.templeModel.findOne({
      where: { slug, publicationStatus: PublicationStatus.Published },
      include: [
        MAIN_IMAGE_INCLUDE,
        {
          model: TempleFacility,
          separate: true,
          include: [{ model: Facility, where: { isActive: true } }],
          order: [['facility', 'displayOrder', 'ASC']],
        },
        {
          model: TemplePolicy,
          separate: true,
          where: { status: PolicyStatus.Active },
          order: [['displayOrder', 'ASC']],
        },
        {
          model: TempleSchedule,
          separate: true,
          where: { status: ScheduleStatus.Active },
          include: [{ model: Facility, attributes: ['id', 'name'] }],
          order: [
            ['dayOfWeek', 'ASC NULLS FIRST'],
            ['startTime', 'ASC'],
          ],
        },
        {
          model: TempleMilestone,
          separate: true,
          where: { isPublic: true },
          order: [
            ['displayOrder', 'ASC'],
            ['plannedDate', 'ASC NULLS LAST'],
          ],
        },
        {
          model: TempleComponent,
          separate: true,
          where: { isPublic: true },
          order: [
            ['displayOrder', 'ASC'],
            ['createdAt', 'ASC'],
          ],
        },
        {
          model: TempleDesignPrincipleLink,
          separate: true,
          include: [
            {
              model: TempleDesignPrinciple,
              where: { status: DesignPrincipleStatus.Active },
            },
          ],
          order: [['designPrinciple', 'displayOrder', 'ASC']],
        },
      ],
    });
    if (!temple) throw this.notFound();
    // A completed temple shows no progress figure: an older update's
    // percentage would contradict its status.
    const latest =
      temple.developmentStatus === DevelopmentStatus.Completed
        ? null
        : await TempleUpdate.findOne({
            attributes: ['progressPercentage'],
            where: {
              templeId: temple.id,
              publicationStatus: PublicationStatus.Published,
              progressPercentage: { [Op.ne]: null },
            },
            order: [
              ['updateDate', 'DESC'],
              ['createdAt', 'DESC'],
            ],
          });
    return {
      temple,
      development: {
        milestones: temple.milestones ?? [],
        components: temple.components ?? [],
        designPrincipleLinks: (temple.designPrincipleLinks ?? []).filter(
          (link) => link.designPrinciple,
        ),
        progressPercentage: latest?.progressPercentage ?? null,
      },
    };
  }

  /** A published temple (budget columns included) by slug, or 404. */
  async getPublished(slug: string): Promise<Temple> {
    const temple = await this.templeModel.findOne({
      where: { slug, publicationStatus: PublicationStatus.Published },
    });
    if (!temple) throw this.notFound();
    return temple;
  }

  /** The id of a published temple, or 404. */
  async getPublishedId(slug: string): Promise<string> {
    const temple = await this.templeModel.findOne({
      attributes: ['id'],
      where: { slug, publicationStatus: PublicationStatus.Published },
    });
    if (!temple) throw this.notFound();
    return temple.id;
  }

  // --- helpers -----------------------------------------------------------------

  private async findPage(
    base: WhereOptions<Temple>,
    query: PublicListTemplesQueryDto | ListTemplesQueryDto,
    view: TempleView | undefined,
    order: Order,
  ): Promise<PaginatedResult<Temple>> {
    const where: WhereOptions<Temple> = { ...(base as object) };
    if (query.developmentStatus)
      where.developmentStatus = query.developmentStatus;
    if (query.operationalStatus)
      where.operationalStatus = query.operationalStatus;
    if (query.state) where.state = { [Op.iLike]: escapeLike(query.state) };
    if (query.district)
      where.district = { [Op.iLike]: escapeLike(query.district) };
    if (query.city) where.city = { [Op.iLike]: escapeLike(query.city) };
    if (query.facility) {
      const sequelize = this.templeModel.sequelize!;
      where.id = {
        [Op.in]: sequelize.literal(
          `(SELECT tf.temple_id FROM temple_facilities tf JOIN facilities f ON f.id = tf.facility_id
            WHERE f.code = ${sequelize.escape(query.facility)} AND tf.availability_status = '${FacilityAvailability.Active}')`,
        ),
      };
    }

    const { rows, count } = await this.templeModel.findAndCountAll({
      // The view is ANDed with the status filters: a status outside the view matches nothing.
      where: andWhere<Temple>(
        andWhere<Temple>(where, view ? viewWhere(view) : undefined),
        searchWhere<Temple>(
          ['name', 'shortDescription', 'city', 'district', 'state'],
          query.search,
        ),
      ),
      include: [MAIN_IMAGE_INCLUDE],
      offset: query.offset,
      limit: query.limit,
      order,
    });
    return PaginatedResult.of(rows, count, query.page, query.limit);
  }

  private assertCoordinates(
    latitude: number | string | null | undefined,
    longitude: number | string | null | undefined,
  ): void {
    if (
      (latitude === null || latitude === undefined) !==
      (longitude === null || longitude === undefined)
    ) {
      throw new AppException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        ErrorCode.BusinessRuleViolation,
        'Give both latitude and longitude, or neither',
      );
    }
  }

  private translateUniqueError(
    error: unknown,
    slug: string | undefined,
  ): unknown {
    if (error instanceof UniqueConstraintError) {
      return slugConflict(slug ?? 'generated');
    }
    return error;
  }

  private notFound(): ResourceNotFoundException {
    return new ResourceNotFoundException('Temple not found');
  }
}
