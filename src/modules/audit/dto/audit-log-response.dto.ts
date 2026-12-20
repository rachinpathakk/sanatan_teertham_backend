import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import type { AuditLog } from '../models/audit-log.model';

export class AuditLogResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'expense.approved' }) action: string;
  @ApiProperty({ example: 'Expense' }) entityType: string;
  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  entityId: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  actorUserId: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) actorEmail:
    string | null;
  @ApiPropertyOptional({
    nullable: true,
    type: Object,
    example: { status: { from: 'SUBMITTED', to: 'APPROVED' } },
  })
  changes: Record<string, unknown> | null;
  @ApiPropertyOptional({ nullable: true, type: Object }) metadata: Record<
    string,
    unknown
  > | null;
  @ApiPropertyOptional({ nullable: true, type: String }) requestId:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) ipAddress:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) userAgent:
    string | null;
  @ApiProperty({ format: 'date-time' }) createdAt: Date;

  static fromModel(log: AuditLog): AuditLogResponseDto {
    const dto = new AuditLogResponseDto();
    dto.id = log.id;
    dto.action = log.action;
    dto.entityType = log.entityType;
    dto.entityId = log.entityId ?? null;
    dto.actorUserId = log.actorUserId ?? null;
    dto.actorEmail = log.actorEmail ?? null;
    dto.changes = log.changes ?? null;
    dto.metadata = log.metadata ?? null;
    dto.requestId = log.requestId ?? null;
    dto.ipAddress = log.ipAddress ?? null;
    dto.userAgent = log.userAgent ?? null;
    dto.createdAt = log.createdAt;
    return dto;
  }
}
