import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op, type Transaction, type WhereOptions } from 'sequelize';

import { ErrorCode } from '../../../common/constants/error-codes';
import {
  AppException,
  ResourceNotFoundException,
} from '../../../common/exceptions/app.exception';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { diffFields, pickDefined } from '../../../common/utils/object.util';
import { PaginatedResult } from '../../../common/utils/pagination.util';
import { andWhere, searchWhere } from '../../../common/utils/query.util';
import { TransactionManager } from '../../../database/transaction.manager';
import { AuditService } from '../../audit/services/audit.service';
import type { MediaUrl } from '../../media/media.types';
import { Media } from '../../media/models/media.model';
import { MediaService, PUBLIC_IMAGE } from '../../media/services/media.service';
import { TestimonialModerationStatus } from '../content.enums';
import type {
  CreateTestimonialDto,
  ListTestimonialsQueryDto,
  ModerateTestimonialDto,
  PublicListTestimonialsQueryDto,
  SubmitTestimonialDto,
  UpdateTestimonialDto,
} from '../dto/testimonial.dto';
import { TestimonialStatsDto } from '../dto/testimonial-response.dto';
import { Testimonial } from '../models/testimonial.model';

const ENTITY = 'Testimonial';

const INCLUDE = [
  { model: Media, as: 'profileImage', attributes: ['id', 'storageKey'] },
];

/** Personal or long fields that are noted as changed but never copied into the audit log. */
const REDACT = ['content', 'submitterEmail', 'moderationNote'];

/** The rule for "shown on the website". The CHECK constraints enforce the same. */
const PUBLIC_TESTIMONIAL_WHERE = {
  moderationStatus: TestimonialModerationStatus.Approved,
  consentToPublish: true,
  publishedAt: { [Op.ne]: null },
} satisfies WhereOptions<Testimonial>;

/**
 * Testimonials: public submissions (always PENDING), staff moderation and the
 * public list. Reading needs content.read, editing content.manage, approving,
 * rejecting and publishing content.publish. Every staff change is audited;
 * the submitter's email and the text itself are never copied into the log.
 */
@Injectable()
export class TestimonialsService {
  private readonly logger = new Logger(TestimonialsService.name);

  constructor(
    @InjectModel(Testimonial)
    private readonly testimonialModel: typeof Testimonial,
    private readonly media: MediaService,
    private readonly transactions: TransactionManager,
    private readonly audit: AuditService,
  ) {}

  get mediaUrl(): MediaUrl {
    return this.media.urlOf;
  }

  // --- public ----------------------------------------------------------------------------

  async listPublic(
    query: PublicListTestimonialsQueryDto,
  ): Promise<PaginatedResult<Testimonial>> {
    const where: WhereOptions<Testimonial> = {
      ...PUBLIC_TESTIMONIAL_WHERE,
      ...(query.featured ? { isFeatured: true } : {}),
    };
    const { rows, count } = await this.testimonialModel.findAndCountAll({
      where,
      include: INCLUDE,
      order: [
        ['isFeatured', 'DESC'],
        ['displayOrder', 'ASC'],
        ['publishedAt', 'DESC'],
        ['id', 'ASC'],
      ],
      offset: query.offset,
      limit: query.limit,
    });
    return PaginatedResult.of(rows, count, query.page, query.limit);
  }

  /** Featured first, for the homepage. */
  async featured(limit: number): Promise<Testimonial[]> {
    return this.testimonialModel.findAll({
      where: PUBLIC_TESTIMONIAL_WHERE,
      include: INCLUDE,
      order: [
        ['isFeatured', 'DESC'],
        ['displayOrder', 'ASC'],
        ['publishedAt', 'DESC'],
        ['id', 'ASC'],
      ],
      limit,
    });
  }

  /** Count and average rating of published testimonials. */
  async stats(): Promise<TestimonialStatsDto> {
    const rows = (await this.testimonialModel.findAll({
      attributes: [
        'rating',
        [this.testimonialModel.sequelize!.fn('COUNT', '*'), 'count'],
      ],
      where: PUBLIC_TESTIMONIAL_WHERE,
      group: ['rating'],
      raw: true,
    })) as unknown as Array<{ rating: number | null; count: string }>;
    const distribution = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
    let total = 0;
    let rated = 0;
    let sum = 0;
    for (const row of rows) {
      const count = Number(row.count);
      total += count;
      if (row.rating === null) continue;
      const rating = row.rating; // SMALLINT: pg returns a number
      rated += count;
      sum += rating * count;
      distribution[String(rating) as keyof typeof distribution] += count;
    }
    return Object.assign(new TestimonialStatsDto(), {
      total,
      rated,
      average: rated === 0 ? null : Math.round((sum / rated) * 10) / 10,
      distribution,
    });
  }

  /**
   * A visitor's submission: stored as PENDING, never public until approved.
   * A filled-in spam trap is accepted quietly and dropped, so bots get no signal.
   */
  async submit(dto: SubmitTestimonialDto): Promise<void> {
    if (dto.website && dto.website.trim() !== '') {
      this.logger.warn('Testimonial submission dropped by the spam trap');
      return;
    }
    await this.testimonialModel.create({
      displayName: dto.displayName,
      title: dto.title ?? null,
      content: dto.content,
      location: dto.location ?? null,
      context: dto.context ?? null,
      relationship: dto.relationship ?? null,
      rating: dto.rating ?? null,
      submitterEmail: dto.email ?? null,
      consentToPublish: dto.consentToPublish === true,
      moderationStatus: TestimonialModerationStatus.Pending,
    });
  }

  // --- staff -----------------------------------------------------------------------------

  async list(
    query: ListTestimonialsQueryDto,
  ): Promise<PaginatedResult<Testimonial>> {
    const where: WhereOptions<Testimonial> = {};
    if (query.moderationStatus) where.moderationStatus = query.moderationStatus;
    if (query.published === true) where.publishedAt = { [Op.ne]: null };
    if (query.published === false) where.publishedAt = null;
    const { rows, count } = await this.testimonialModel.findAndCountAll({
      where: andWhere<Testimonial>(
        where,
        searchWhere<Testimonial>(
          ['displayName', 'title', 'content'],
          query.search,
        ),
      ),
      include: INCLUDE,
      order: [
        ['submittedAt', 'DESC'],
        ['id', 'ASC'],
      ],
      offset: query.offset,
      limit: query.limit,
    });
    return PaginatedResult.of(rows, count, query.page, query.limit);
  }

  async get(id: string, transaction?: Transaction): Promise<Testimonial> {
    const row = await this.testimonialModel.findByPk(id, {
      include: INCLUDE,
      transaction,
    });
    if (!row) throw this.notFound();
    return row;
  }

  /** Staff entering a testimonial received in writing. Starts PENDING. */
  async create(
    dto: CreateTestimonialDto,
    actor: AuthenticatedUser,
  ): Promise<Testimonial> {
    const id = await this.transactions.run(async (transaction) => {
      await this.media.assertUsable(
        dto.profileMediaId,
        PUBLIC_IMAGE,
        transaction,
      );
      const row = await this.testimonialModel.create(
        {
          displayName: dto.displayName,
          title: dto.title ?? null,
          content: dto.content,
          location: dto.location ?? null,
          context: dto.context ?? null,
          relationship: dto.relationship ?? null,
          rating: dto.rating ?? null,
          profileMediaId: dto.profileMediaId ?? null,
          consentToPublish: dto.consentToPublish,
          displayOrder: dto.displayOrder ?? 0,
          moderationStatus: TestimonialModerationStatus.Pending,
        },
        { transaction },
      );
      await this.record('testimonial.created', row.id, actor, transaction, {
        displayName: row.displayName,
        consentToPublish: row.consentToPublish,
      });
      return row.id;
    });
    return this.get(id);
  }

  /**
   * Edits display fields, order, featuring and consent. Withdrawing consent
   * takes it off the website at once; featuring needs it to be published.
   */
  async update(
    id: string,
    dto: UpdateTestimonialDto,
    actor: AuthenticatedUser,
  ): Promise<Testimonial> {
    await this.transactions.run(async (transaction) => {
      const row = await this.lock(id, transaction);
      const changes: Partial<Testimonial> = pickDefined(dto);
      if (changes.profileMediaId)
        await this.media.assertUsable(
          changes.profileMediaId,
          PUBLIC_IMAGE,
          transaction,
        );
      if (changes.consentToPublish === false) {
        changes.publishedAt = null;
        changes.isFeatured = false;
      }
      const willBePublished =
        (changes.publishedAt === undefined
          ? row.publishedAt
          : changes.publishedAt) !== null;
      if (changes.isFeatured === true && !willBePublished) {
        throw new AppException(
          HttpStatus.CONFLICT,
          ErrorCode.InvalidStateTransition,
          'Only a published testimonial can be featured',
        );
      }
      const diff = diffFields(row.get({ plain: true }), changes, {
        redact: REDACT,
      });
      if (Object.keys(diff).length === 0) return;
      row.set(changes);
      await row.save({ transaction });
      await this.record('testimonial.updated', id, actor, transaction, diff);
    });
    return this.get(id);
  }

  /** PENDING | REJECTED -> APPROVED and published. Needs consent. */
  async approve(
    id: string,
    dto: ModerateTestimonialDto,
    actor: AuthenticatedUser,
  ): Promise<Testimonial> {
    return this.moderate(id, actor, 'testimonial.approved', (row) => {
      if (row.moderationStatus === TestimonialModerationStatus.Approved)
        throw this.conflict('The testimonial is already approved');
      this.assertConsent(row);
      return {
        moderationStatus: TestimonialModerationStatus.Approved,
        publishedAt: new Date(),
        moderationNote: dto.note ?? row.moderationNote ?? null,
      };
    });
  }

  /** PENDING | APPROVED -> REJECTED, off the website and unfeatured. */
  async reject(
    id: string,
    dto: ModerateTestimonialDto,
    actor: AuthenticatedUser,
  ): Promise<Testimonial> {
    return this.moderate(id, actor, 'testimonial.rejected', (row) => {
      if (row.moderationStatus === TestimonialModerationStatus.Rejected)
        throw this.conflict('The testimonial is already rejected');
      return {
        moderationStatus: TestimonialModerationStatus.Rejected,
        publishedAt: null,
        isFeatured: false,
        moderationNote: dto.note ?? row.moderationNote ?? null,
      };
    });
  }

  /** An APPROVED testimonial back on the website. */
  async publish(id: string, actor: AuthenticatedUser): Promise<Testimonial> {
    return this.moderate(id, actor, 'testimonial.published', (row) => {
      if (row.moderationStatus !== TestimonialModerationStatus.Approved)
        throw this.conflict('Approve the testimonial before publishing it');
      if (row.publishedAt)
        throw this.conflict('The testimonial is already published');
      this.assertConsent(row);
      return { publishedAt: new Date() };
    });
  }

  /** Off the website; stays APPROVED so it can be published again. */
  async unpublish(id: string, actor: AuthenticatedUser): Promise<Testimonial> {
    return this.moderate(id, actor, 'testimonial.unpublished', (row) => {
      if (!row.publishedAt)
        throw this.conflict('The testimonial is not published');
      return { publishedAt: null, isFeatured: false };
    });
  }

  /** Removes it for good (inappropriate, or withdrawn by the person). */
  async delete(id: string, actor: AuthenticatedUser): Promise<void> {
    await this.transactions.run(async (transaction) => {
      const row = await this.lock(id, transaction);
      await row.destroy({ transaction });
      await this.record('testimonial.deleted', id, actor, transaction, {
        displayName: row.displayName,
        moderationStatus: row.moderationStatus,
      });
    });
  }

  // --- helpers ---------------------------------------------------------------------------

  private async moderate(
    id: string,
    actor: AuthenticatedUser,
    action: string,
    next: (row: Testimonial) => Partial<Testimonial>,
  ): Promise<Testimonial> {
    await this.transactions.run(async (transaction) => {
      const row = await this.lock(id, transaction);
      const from = row.moderationStatus;
      const wasPublished = row.publishedAt !== null;
      const changes = next(row);
      row.set({ ...changes, moderatedBy: actor.id, moderatedAt: new Date() });
      await row.save({ transaction });
      await this.record(action, id, actor, transaction, {
        moderationStatus: { from, to: row.moderationStatus },
        published: { from: wasPublished, to: row.publishedAt !== null },
      });
    });
    return this.get(id);
  }

  private assertConsent(row: Testimonial): void {
    if (!row.consentToPublish) {
      throw new AppException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        ErrorCode.BusinessRuleViolation,
        'The person has not consented to publication',
      );
    }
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

  private async lock(
    id: string,
    transaction: Transaction,
  ): Promise<Testimonial> {
    const row = await this.testimonialModel.findByPk(id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!row) throw this.notFound();
    return row;
  }

  private conflict(message: string): AppException {
    return new AppException(
      HttpStatus.CONFLICT,
      ErrorCode.InvalidStateTransition,
      message,
    );
  }

  private notFound(): ResourceNotFoundException {
    return new ResourceNotFoundException('Testimonial not found');
  }
}
