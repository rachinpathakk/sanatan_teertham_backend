import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import {
  ForeignKeyConstraintError,
  Op,
  type Includeable,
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
import { PaginatedResult } from '../../../common/utils/pagination.util';
import { andWhere, searchWhere } from '../../../common/utils/query.util';
import { TransactionManager } from '../../../database/transaction.manager';
import { AuditService } from '../../audit/services/audit.service';
import type { MediaUrl } from '../../media/media.types';
import { Media } from '../../media/models/media.model';
import { MediaService, PUBLIC_IMAGE } from '../../media/services/media.service';
import type {
  CreateTrusteeDto,
  CreateTrusteeTermDto,
  ListTrusteesQueryDto,
  UpdateTrusteeDto,
  UpdateTrusteeTermDto,
} from '../dto/trustee.dto';
import { TrusteeStatus } from '../governance.enums';
import { Trustee } from '../models/trustee.model';
import { TrusteeTerm } from '../models/trustee-term.model';

const ENTITY = 'Trustee';

/** Contact details are personal data: audit records note that they changed, not their values. */
const PERSONAL_FIELDS = ['email', 'phone', 'address'] as const;

const PHOTO_INCLUDE: Includeable = {
  model: Media,
  as: 'photo',
  attributes: ['id', 'storageKey'],
};

function ruleViolation(message: string): AppException {
  return new AppException(
    HttpStatus.UNPROCESSABLE_ENTITY,
    ErrorCode.BusinessRuleViolation,
    message,
  );
}

/** Two date ranges overlap; a null end means "ongoing". */
function overlaps(
  startA: string,
  endA: string | null,
  startB: string,
  endB: string | null,
): boolean {
  return (endB === null || startA <= endB) && (endA === null || startB <= endA);
}

/**
 * Trustees and their terms of office. Trustees are not login users. Their
 * governance history is kept: trustees are deactivated rather than deleted
 * (deletion is only possible for a record with no terms or documents, i.e.
 * one created by mistake), and terms are corrected or closed, never deleted.
 */
@Injectable()
export class TrusteesService {
  constructor(
    @InjectModel(Trustee) private readonly trusteeModel: typeof Trustee,
    @InjectModel(TrusteeTerm) private readonly termModel: typeof TrusteeTerm,
    private readonly media: MediaService,
    private readonly transactions: TransactionManager,
    private readonly audit: AuditService,
  ) {}

  get mediaUrl(): MediaUrl {
    return this.media.urlOf;
  }

  // --- trustees ----------------------------------------------------------------

  async list(query: ListTrusteesQueryDto): Promise<PaginatedResult<Trustee>> {
    const where: WhereOptions<Trustee> = {};
    if (query.status) where.status = query.status;
    const { rows, count } = await this.trusteeModel.findAndCountAll({
      where: andWhere<Trustee>(
        where,
        searchWhere<Trustee>(
          ['fullName', 'designation', 'email'],
          query.search,
        ),
      ),
      include: [PHOTO_INCLUDE],
      offset: query.offset,
      limit: query.limit,
      order: [
        [query.sortBy, query.sortOrder],
        ['fullName', 'ASC'],
        ['id', 'ASC'],
      ],
    });
    return PaginatedResult.of(rows, count, query.page, query.limit);
  }

  /** Active trustees for the website, in display order. */
  listPublic(): Promise<Trustee[]> {
    return this.trusteeModel.findAll({
      where: { status: TrusteeStatus.Active },
      include: [PHOTO_INCLUDE],
      order: [
        ['displayOrder', 'ASC'],
        ['fullName', 'ASC'],
      ],
    });
  }

  async get(id: string, transaction?: Transaction): Promise<Trustee> {
    const trustee = await this.trusteeModel.findByPk(id, {
      include: [PHOTO_INCLUDE],
      transaction,
    });
    if (!trustee) throw this.notFound();
    return trustee;
  }

  /** 422 unless the trustee exists (for documents that reference one). */
  async assertExists(id: string, transaction?: Transaction): Promise<void> {
    if ((await this.trusteeModel.count({ where: { id }, transaction })) === 0) {
      throw new AppException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        ErrorCode.NotFound,
        `Trustee ${id} does not exist`,
      );
    }
  }

  async create(
    dto: CreateTrusteeDto,
    actor: AuthenticatedUser,
  ): Promise<Trustee> {
    const id = await this.transactions.run(async (transaction) => {
      await this.media.assertUsable(
        dto.photoMediaId,
        PUBLIC_IMAGE,
        transaction,
      );
      const trustee = await this.trusteeModel.create(
        { ...plainFields(dto), createdBy: actor.id, updatedBy: actor.id },
        { transaction },
      );
      await this.audit.record(
        {
          action: 'trustee.created',
          entityType: ENTITY,
          entityId: trustee.id,
          changes: {
            fullName: trustee.fullName,
            designation: trustee.designation,
            status: trustee.status,
          },
          actor,
        },
        transaction,
      );
      return trustee.id;
    });
    return this.get(id);
  }

  async update(
    id: string,
    dto: UpdateTrusteeDto,
    actor: AuthenticatedUser,
  ): Promise<Trustee> {
    await this.transactions.run(async (transaction) => {
      const trustee = await this.lockTrustee(id, transaction);
      const changes = pickDefined(dto);
      if (changes.photoMediaId)
        await this.media.assertUsable(
          changes.photoMediaId,
          PUBLIC_IMAGE,
          transaction,
        );
      const diff = diffFields(trustee.get({ plain: true }), changes, {
        redact: PERSONAL_FIELDS,
      });
      if (Object.keys(diff).length === 0) return;
      trustee.set({ ...changes, updatedBy: actor.id });
      await trustee.save({ transaction });
      await this.audit.record(
        {
          action: 'trustee.updated',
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

  /** Only for a record created by mistake: a trustee with terms or documents is deactivated instead. */
  async delete(id: string, actor: AuthenticatedUser): Promise<void> {
    try {
      await this.transactions.run(async (transaction) => {
        const trustee = await this.lockTrustee(id, transaction);
        await trustee.destroy({ transaction });
        await this.audit.record(
          {
            action: 'trustee.deleted',
            entityType: ENTITY,
            entityId: id,
            changes: { fullName: trustee.fullName },
            actor,
          },
          transaction,
        );
      });
    } catch (error) {
      if (error instanceof ForeignKeyConstraintError) {
        throw new ResourceConflictException(
          'The trustee has terms of office or documents on record; set the status to INACTIVE instead',
          ErrorCode.ResourceInUse,
        );
      }
      throw error;
    }
  }

  // --- terms of office -----------------------------------------------------------

  async listTerms(trusteeId: string): Promise<TrusteeTerm[]> {
    await this.get(trusteeId);
    return this.termModel.findAll({
      where: { trusteeId },
      order: [
        ['startDate', 'DESC'],
        ['createdAt', 'DESC'],
      ],
    });
  }

  async createTerm(
    trusteeId: string,
    dto: CreateTrusteeTermDto,
    actor: AuthenticatedUser,
  ): Promise<TrusteeTerm> {
    return this.transactions.run(async (transaction) => {
      await this.lockTrustee(trusteeId, transaction);
      await this.assertTermFits(
        trusteeId,
        dto.startDate,
        dto.endDate ?? null,
        null,
        transaction,
      );
      const term = await this.termModel.create(
        { ...plainFields(dto), trusteeId, createdBy: actor.id },
        { transaction },
      );
      await this.audit.record(
        {
          action: 'trustee.term_added',
          entityType: ENTITY,
          entityId: trusteeId,
          changes: {
            designation: term.designation,
            startDate: term.startDate,
            endDate: term.endDate ?? null,
          },
          metadata: { termId: term.id },
          actor,
        },
        transaction,
      );
      return term;
    });
  }

  async updateTerm(
    trusteeId: string,
    termId: string,
    dto: UpdateTrusteeTermDto,
    actor: AuthenticatedUser,
  ): Promise<TrusteeTerm> {
    return this.transactions.run(async (transaction) => {
      await this.lockTrustee(trusteeId, transaction);
      const term = await this.termModel.findOne({
        where: { id: termId, trusteeId },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!term)
        throw new ResourceNotFoundException('Term of office not found');
      const changes = pickDefined(dto);
      await this.assertTermFits(
        trusteeId,
        changes.startDate ?? term.startDate,
        changes.endDate === undefined
          ? (term.endDate ?? null)
          : changes.endDate,
        termId,
        transaction,
      );
      const diff = diffFields(term.get({ plain: true }), changes);
      if (Object.keys(diff).length > 0) {
        term.set(changes);
        await term.save({ transaction });
        await this.audit.record(
          {
            action: 'trustee.term_updated',
            entityType: ENTITY,
            entityId: trusteeId,
            changes: diff,
            metadata: { termId },
            actor,
          },
          transaction,
        );
      }
      return term;
    });
  }

  // --- helpers -----------------------------------------------------------------

  /** Valid dates, and no overlap with the trustee's other terms. The trustee row is locked by the caller. */
  private async assertTermFits(
    trusteeId: string,
    startDate: string,
    endDate: string | null,
    excludeTermId: string | null,
    transaction: Transaction,
  ): Promise<void> {
    if (endDate && endDate < startDate)
      throw ruleViolation('endDate must not be before startDate');
    const where: WhereOptions<TrusteeTerm> = { trusteeId };
    if (excludeTermId) where.id = { [Op.ne]: excludeTermId };
    const others = await this.termModel.findAll({
      where,
      attributes: ['id', 'startDate', 'endDate'],
      transaction,
    });
    const clash = others.find((other) =>
      overlaps(startDate, endDate, other.startDate, other.endDate ?? null),
    );
    if (clash) {
      throw ruleViolation(
        `The term overlaps another term of this trustee (${clash.startDate} to ${clash.endDate ?? 'ongoing'}); close that term first`,
      );
    }
  }

  private async lockTrustee(
    id: string,
    transaction: Transaction,
  ): Promise<Trustee> {
    const trustee = await this.trusteeModel.findByPk(id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!trustee) throw this.notFound();
    return trustee;
  }

  private notFound(): ResourceNotFoundException {
    return new ResourceNotFoundException('Trustee not found');
  }
}
