import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import type { WhereOptions } from 'sequelize';

import { ResourceNotFoundException } from '../../../common/exceptions/app.exception';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { diffFields, pickDefined } from '../../../common/utils/object.util';
import { PaginatedResult } from '../../../common/utils/pagination.util';
import {
  andWhere,
  rangeWhere,
  searchWhere,
} from '../../../common/utils/query.util';
import { TransactionManager } from '../../../database/transaction.manager';
import { AuditService } from '../../audit/services/audit.service';
import { InquiryStatus } from '../communications.enums';
import type {
  CreateContactInquiryDto,
  ListContactInquiriesQueryDto,
  UpdateContactInquiryDto,
} from '../dto/communications.dto';
import { ContactInquiry } from '../models/contact-inquiry.model';

const ENTITY = 'ContactInquiry';

/**
 * Contact-form messages. Anyone can send one; only staff with
 * contact_inquiries.read can read them. Audit entries never carry the
 * sender's details or message.
 */
@Injectable()
export class ContactInquiriesService {
  constructor(
    @InjectModel(ContactInquiry)
    private readonly inquiryModel: typeof ContactInquiry,
    private readonly transactions: TransactionManager,
    private readonly audit: AuditService,
  ) {}

  async submit(dto: CreateContactInquiryDto): Promise<void> {
    await this.transactions.run(async (transaction) => {
      const inquiry = await this.inquiryModel.create(
        {
          name: dto.name,
          email: dto.email,
          phone: dto.phone ?? null,
          subject: dto.subject,
          message: dto.message,
        },
        { transaction },
      );
      await this.audit.record(
        {
          action: 'contact_inquiry.received',
          entityType: ENTITY,
          entityId: inquiry.id,
          actor: null,
        },
        transaction,
      );
    });
  }

  async list(
    query: ListContactInquiriesQueryDto,
  ): Promise<PaginatedResult<ContactInquiry>> {
    const where: WhereOptions<ContactInquiry> = {};
    if (query.status) where.status = query.status;
    const received = rangeWhere(
      query.receivedFrom ? new Date(query.receivedFrom) : undefined,
      query.receivedTo ? new Date(query.receivedTo) : undefined,
    );
    if (received) where.createdAt = received;
    const { rows, count } = await this.inquiryModel.findAndCountAll({
      where: andWhere<ContactInquiry>(
        where,
        searchWhere<ContactInquiry>(['name', 'email', 'subject'], query.search),
      ),
      offset: query.offset,
      limit: query.limit,
      order: [
        ['createdAt', query.sortOrder],
        ['id', 'ASC'],
      ],
    });
    return PaginatedResult.of(rows, count, query.page, query.limit);
  }

  async get(id: string): Promise<ContactInquiry> {
    const inquiry = await this.inquiryModel.findByPk(id);
    if (!inquiry)
      throw new ResourceNotFoundException('Contact inquiry not found');
    return inquiry;
  }

  /** Status and internal notes. The handler is whoever last changed it; RESPONDED stamps respondedAt once. */
  async update(
    id: string,
    dto: UpdateContactInquiryDto,
    actor: AuthenticatedUser,
  ): Promise<ContactInquiry> {
    await this.transactions.run(async (transaction) => {
      const inquiry = await this.inquiryModel.findByPk(id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!inquiry)
        throw new ResourceNotFoundException('Contact inquiry not found');
      const changes = pickDefined(dto);
      const diff = diffFields(inquiry.get({ plain: true }), changes, {
        redact: ['internalNotes'],
      });
      if (Object.keys(diff).length === 0) return;
      inquiry.set({ ...changes, handledBy: actor.id });
      if (changes.status === InquiryStatus.Responded && !inquiry.respondedAt)
        inquiry.respondedAt = new Date();
      await inquiry.save({ transaction });
      await this.audit.record(
        {
          action: 'contact_inquiry.updated',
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
}
