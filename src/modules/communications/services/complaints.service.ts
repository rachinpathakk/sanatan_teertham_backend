import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import type { Includeable, Transaction, WhereOptions } from 'sequelize';

import { ErrorCode } from '../../../common/constants/error-codes';
import { PublicationStatus } from '../../../common/enums/publication-status.enum';
import {
  AppException,
  ResourceNotFoundException,
  ValidationException,
} from '../../../common/exceptions/app.exception';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { diffFields, pickDefined } from '../../../common/utils/object.util';
import { PaginatedResult } from '../../../common/utils/pagination.util';
import {
  andWhere,
  rangeWhere,
  searchWhere,
} from '../../../common/utils/query.util';
import {
  DocumentNumberService,
  DocumentNumberType,
} from '../../../database/document-number.service';
import { TransactionManager } from '../../../database/transaction.manager';
import { AuditService } from '../../audit/services/audit.service';
import { Temple } from '../../temples/models/temple.model';
import { User } from '../../users/models/user.model';
import {
  assertComplaintTransition,
  isFinalComplaintStatus,
  phoneDigits,
} from '../communications.rules';
import type {
  ChangeComplaintStatusDto,
  ComplaintStatusLookupDto,
  CreateComplaintDto,
  ListComplaintsQueryDto,
  UpdateComplaintDto,
} from '../dto/communications.dto';
import { Complaint } from '../models/complaint.model';

const ENTITY = 'Complaint';

const INCLUDE: Includeable[] = [
  { model: Temple, as: 'temple', attributes: ['id', 'name'] },
  {
    model: User,
    as: 'assignee',
    attributes: ['id', 'email', 'firstName', 'lastName'],
  },
];

/**
 * Complaints and grievances. The public can file one and later see its
 * status by number plus the email or phone they gave; everything else needs
 * complaints.read / complaints.manage. Audit entries never carry the
 * complainant's details or the complaint text.
 */
@Injectable()
export class ComplaintsService {
  constructor(
    @InjectModel(Complaint) private readonly complaintModel: typeof Complaint,
    @InjectModel(Temple) private readonly templeModel: typeof Temple,
    @InjectModel(User) private readonly userModel: typeof User,
    private readonly numbers: DocumentNumberService,
    private readonly transactions: TransactionManager,
    private readonly audit: AuditService,
  ) {}

  async submit(dto: CreateComplaintDto): Promise<Complaint> {
    if (!dto.email && !dto.phone) {
      throw new ValidationException([
        { field: 'email', message: 'Give an email address or a phone number' },
      ]);
    }
    return this.transactions.run(async (transaction) => {
      let templeId: string | null = null;
      if (dto.templeSlug) {
        const temple = await this.templeModel.findOne({
          where: {
            slug: dto.templeSlug,
            publicationStatus: PublicationStatus.Published,
          },
          attributes: ['id'],
          transaction,
        });
        if (!temple) throw new ResourceNotFoundException('Temple not found');
        templeId = temple.id;
      }
      const complaint = await this.complaintModel.create(
        {
          complaintNumber: await this.numbers.next(
            DocumentNumberType.Complaint,
            transaction,
          ),
          complainantName: dto.complainantName,
          email: dto.email ?? null,
          phone: dto.phone ?? null,
          templeId,
          category: dto.category,
          subject: dto.subject,
          description: dto.description,
        },
        { transaction },
      );
      await this.audit.record(
        {
          action: 'complaint.submitted',
          entityType: ENTITY,
          entityId: complaint.id,
          changes: {
            complaintNumber: complaint.complaintNumber,
            category: complaint.category,
          },
          actor: null,
        },
        transaction,
      );
      return complaint;
    });
  }

  /**
   * The complaint, if the number exists AND the email or phone matches what
   * was given with it. Every mismatch is the same 404, so the endpoint cannot
   * be used to learn which complaint numbers exist.
   */
  async lookupStatus(dto: ComplaintStatusLookupDto): Promise<Complaint> {
    if (!dto.email && !dto.phone) {
      throw new ValidationException([
        {
          field: 'email',
          message:
            'Give the email address or phone number used for the complaint',
        },
      ]);
    }
    const complaint = await this.complaintModel.findOne({
      where: { complaintNumber: dto.complaintNumber },
    });
    const matches =
      complaint !== null &&
      ((dto.email !== undefined && complaint.email === dto.email) ||
        (dto.phone !== undefined &&
          complaint.phone !== null &&
          phoneDigits(complaint.phone) === phoneDigits(dto.phone)));
    if (!complaint || !matches)
      throw new ResourceNotFoundException('No complaint matches these details');
    return complaint;
  }

  async list(
    query: ListComplaintsQueryDto,
  ): Promise<PaginatedResult<Complaint>> {
    const where: WhereOptions<Complaint> = {};
    if (query.status) where.status = query.status;
    if (query.category) where.category = query.category;
    if (query.templeId) where.templeId = query.templeId;
    if (query.assignedTo) where.assignedTo = query.assignedTo;
    const created = rangeWhere(
      query.createdFrom ? new Date(query.createdFrom) : undefined,
      query.createdTo ? new Date(query.createdTo) : undefined,
    );
    if (created) where.createdAt = created;
    const { rows, count } = await this.complaintModel.findAndCountAll({
      where: andWhere<Complaint>(
        where,
        searchWhere<Complaint>(
          ['complaintNumber', 'complainantName', 'email', 'phone', 'subject'],
          query.search,
        ),
      ),
      include: INCLUDE,
      offset: query.offset,
      limit: query.limit,
      order: [
        [query.sortBy, query.sortOrder],
        ['id', 'ASC'],
      ],
    });
    return PaginatedResult.of(rows, count, query.page, query.limit);
  }

  async get(id: string, transaction?: Transaction): Promise<Complaint> {
    const complaint = await this.complaintModel.findByPk(id, {
      include: INCLUDE,
      transaction,
    });
    if (!complaint) throw this.notFound();
    return complaint;
  }

  /** Category and assignment. The assignee must be an active staff account. */
  async update(
    id: string,
    dto: UpdateComplaintDto,
    actor: AuthenticatedUser,
  ): Promise<Complaint> {
    await this.transactions.run(async (transaction) => {
      const complaint = await this.lock(id, transaction);
      const changes = pickDefined(dto);
      if (changes.assignedTo)
        await this.assertAssignable(changes.assignedTo, transaction);
      const diff = diffFields(complaint.get({ plain: true }), changes);
      if (Object.keys(diff).length === 0) return;
      complaint.set(changes);
      await complaint.save({ transaction });
      await this.audit.record(
        {
          action: 'complaint.updated',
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

  /** Moves the complaint along its workflow; final statuses need resolution notes. */
  async changeStatus(
    id: string,
    dto: ChangeComplaintStatusDto,
    actor: AuthenticatedUser,
  ): Promise<Complaint> {
    await this.transactions.run(async (transaction) => {
      const complaint = await this.lock(id, transaction);
      const from = complaint.status;
      assertComplaintTransition(from, dto.status);
      const final = isFinalComplaintStatus(dto.status);
      if (final && !dto.resolutionNotes) {
        throw new AppException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          ErrorCode.BusinessRuleViolation,
          `resolutionNotes are required to mark a complaint ${dto.status}`,
        );
      }
      complaint.status = dto.status;
      if (dto.resolutionNotes) complaint.resolutionNotes = dto.resolutionNotes;
      // A final status records when it was reached; reopening clears it.
      if (final) complaint.resolvedAt ??= new Date();
      else complaint.resolvedAt = null;
      await complaint.save({ transaction });
      await this.audit.record(
        {
          action: 'complaint.status_changed',
          entityType: ENTITY,
          entityId: id,
          changes: { status: { from, to: dto.status } },
          metadata: {
            resolutionNotesUpdated: dto.resolutionNotes !== undefined,
          },
          actor,
        },
        transaction,
      );
    });
    return this.get(id);
  }

  private async assertAssignable(
    userId: string,
    transaction: Transaction,
  ): Promise<void> {
    const user = await this.userModel.findByPk(userId, {
      attributes: ['id', 'isActive'],
      transaction,
    });
    if (!user?.isActive) {
      throw new AppException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        ErrorCode.BusinessRuleViolation,
        'A complaint can only be assigned to an active staff account',
      );
    }
  }

  private async lock(id: string, transaction: Transaction): Promise<Complaint> {
    const complaint = await this.complaintModel.findByPk(id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!complaint) throw this.notFound();
    return complaint;
  }

  private notFound(): ResourceNotFoundException {
    return new ResourceNotFoundException('Complaint not found');
  }
}
