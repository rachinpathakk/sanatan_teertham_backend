import { Controller, Get, HttpStatus, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import {
  ApiErrorResponses,
  ApiPaginatedResponse,
} from '../../../common/decorators/api-response.decorators';
import { RequirePermissions } from '../../../common/decorators/permissions.decorator';
import { ResponseMessage } from '../../../common/decorators/response.decorators';
import { PermissionCode } from '../../../common/enums/permission.enum';
import type { PaginatedResult } from '../../../common/utils/pagination.util';
import { AuditLogResponseDto } from '../dto/audit-log-response.dto';
import { ListAuditLogsQueryDto } from '../dto/list-audit-logs-query.dto';
import { AuditService } from '../services/audit.service';

@ApiTags('Admin: Audit log')
@ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.TOO_MANY_REQUESTS)
@Controller({ path: 'admin/audit-logs', version: '1' })
export class AuditLogsController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @RequirePermissions(PermissionCode.AuditLogsRead)
  @ApiOperation({ summary: 'Search the audit trail (newest first by default)' })
  @ApiPaginatedResponse(AuditLogResponseDto)
  @ResponseMessage('Audit log retrieved successfully')
  async list(
    @Query() query: ListAuditLogsQueryDto,
  ): Promise<PaginatedResult<AuditLogResponseDto>> {
    return (await this.auditService.list(query)).map((log) =>
      AuditLogResponseDto.fromModel(log),
    );
  }
}
