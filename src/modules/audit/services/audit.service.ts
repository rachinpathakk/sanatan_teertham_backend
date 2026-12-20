import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op, type Transaction, type WhereOptions } from 'sequelize';

import { RequestContext } from '../../../common/context/request-context';
import { PaginatedResult } from '../../../common/utils/pagination.util';
import { rangeWhere } from '../../../common/utils/query.util';
import type { ListAuditLogsQueryDto } from '../dto/list-audit-logs-query.dto';
import { AuditLog } from '../models/audit-log.model';

export interface AuditActor {
  id: string;
  email: string;
}

export interface AuditEntry {
  /** `<entity>.<verb>`, e.g. `donation.confirmed`. */
  action: string;
  /** Entity name, e.g. `Donation`. */
  entityType: string;
  entityId?: string | null;
  /** Field-level `{ field: { from, to } }` or a snapshot of key values. */
  changes?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
  /** Defaults to the authenticated user of the current request. */
  actor?: AuditActor | null;
}

/**
 * Writes the audit trail. Call `record` with the SAME transaction as the
 * change it describes, so the entry commits or rolls back with it.
 *
 * Never put secrets (passwords, tokens, signatures) or full payment payloads
 * into `changes` or `metadata`; personal data only where it is the point of
 * the record, and redacted otherwise (see diffFields' `redact` option).
 */
@Injectable()
export class AuditService {
  constructor(
    @InjectModel(AuditLog) private readonly auditLogModel: typeof AuditLog,
  ) {}

  async record(entry: AuditEntry, transaction?: Transaction): Promise<void> {
    const context = RequestContext.current();
    const actorId =
      entry.actor === undefined ? context?.userId : entry.actor?.id;
    const actorEmail =
      entry.actor === undefined ? context?.userEmail : entry.actor?.email;
    await this.auditLogModel.create(
      {
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        actorUserId: actorId ?? null,
        actorEmail: actorEmail ?? null,
        changes:
          entry.changes && Object.keys(entry.changes).length > 0
            ? entry.changes
            : null,
        metadata: entry.metadata ?? null,
        requestId: context?.requestId ?? null,
        ipAddress: context?.ipAddress ?? null,
        userAgent: context?.userAgent ?? null,
      },
      { transaction },
    );
  }

  async list(query: ListAuditLogsQueryDto): Promise<PaginatedResult<AuditLog>> {
    const where: WhereOptions<AuditLog> = {};
    if (query.entityType) where.entityType = query.entityType;
    if (query.entityId) where.entityId = query.entityId;
    if (query.actorUserId) where.actorUserId = query.actorUserId;
    if (query.action) where.action = { [Op.startsWith]: query.action };
    const createdAt = rangeWhere(
      query.from ? new Date(query.from) : undefined,
      query.to ? new Date(query.to) : undefined,
    );
    if (createdAt) where.createdAt = createdAt;

    const { rows, count } = await this.auditLogModel.findAndCountAll({
      where,
      offset: query.offset,
      limit: query.limit,
      order: [
        ['createdAt', query.sortOrder],
        ['id', query.sortOrder],
      ],
    });
    return PaginatedResult.of(rows, count, query.page, query.limit);
  }

  /** The audit trail of one record, oldest first (e.g. an expense's approval history). */
  forEntity(
    entityType: string,
    entityId: string,
    limit = 500,
  ): Promise<AuditLog[]> {
    return this.auditLogModel.findAll({
      where: { entityType, entityId },
      order: [
        ['createdAt', 'ASC'],
        ['id', 'ASC'],
      ],
      limit,
    });
  }
}
