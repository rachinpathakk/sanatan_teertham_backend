import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import {
  ApiErrorResponses,
  ApiPaginatedResponse,
  ApiWrappedResponse,
} from '../../../common/decorators/api-response.decorators';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../../common/decorators/permissions.decorator';
import { ResponseMessage } from '../../../common/decorators/response.decorators';
import { PermissionCode } from '../../../common/enums/permission.enum';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { uuidParam } from '../../../common/pipes/parse-uuid.pipe';
import type { PaginatedResult } from '../../../common/utils/pagination.util';
import {
  ChangeComplaintStatusDto,
  ListComplaintsQueryDto,
  ListContactInquiriesQueryDto,
  UpdateComplaintDto,
  UpdateContactInquiryDto,
} from '../dto/communications.dto';
import {
  ComplaintResponseDto,
  ContactInquiryResponseDto,
} from '../dto/communications-response.dto';
import { ComplaintsService } from '../services/complaints.service';
import { ContactInquiriesService } from '../services/contact-inquiries.service';

@ApiTags('Admin: Contact inquiries')
@ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.TOO_MANY_REQUESTS)
@Controller({ path: 'admin/contact-inquiries', version: '1' })
export class ContactInquiriesAdminController {
  constructor(private readonly inquiries: ContactInquiriesService) {}

  @Get()
  @RequirePermissions(PermissionCode.ContactInquiriesRead)
  @ApiOperation({ summary: 'List contact-form messages' })
  @ApiPaginatedResponse(ContactInquiryResponseDto)
  @ResponseMessage('Contact inquiries retrieved successfully')
  async list(
    @Query() query: ListContactInquiriesQueryDto,
  ): Promise<PaginatedResult<ContactInquiryResponseDto>> {
    return (await this.inquiries.list(query)).map((inquiry) =>
      ContactInquiryResponseDto.fromModel(inquiry),
    );
  }

  @Get(':id')
  @RequirePermissions(PermissionCode.ContactInquiriesRead)
  @ApiOperation({ summary: 'Get a contact-form message' })
  @ApiWrappedResponse(ContactInquiryResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Contact inquiry retrieved successfully')
  async get(
    @Param('id', uuidParam('id')) id: string,
  ): Promise<ContactInquiryResponseDto> {
    return ContactInquiryResponseDto.fromModel(await this.inquiries.get(id));
  }

  @Patch(':id')
  @RequirePermissions(PermissionCode.ContactInquiriesManage)
  @ApiOperation({ summary: 'Update the status or internal notes of a message' })
  @ApiWrappedResponse(ContactInquiryResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Contact inquiry updated successfully')
  async update(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: UpdateContactInquiryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<ContactInquiryResponseDto> {
    return ContactInquiryResponseDto.fromModel(
      await this.inquiries.update(id, dto, actor),
    );
  }
}

@ApiTags('Admin: Complaints')
@ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.TOO_MANY_REQUESTS)
@Controller({ path: 'admin/complaints', version: '1' })
export class ComplaintsAdminController {
  constructor(private readonly complaints: ComplaintsService) {}

  @Get()
  @RequirePermissions(PermissionCode.ComplaintsRead)
  @ApiOperation({ summary: 'List complaints' })
  @ApiPaginatedResponse(ComplaintResponseDto)
  @ResponseMessage('Complaints retrieved successfully')
  async list(
    @Query() query: ListComplaintsQueryDto,
  ): Promise<PaginatedResult<ComplaintResponseDto>> {
    return (await this.complaints.list(query)).map((complaint) =>
      ComplaintResponseDto.fromModel(complaint),
    );
  }

  @Get(':id')
  @RequirePermissions(PermissionCode.ComplaintsRead)
  @ApiOperation({ summary: 'Get a complaint' })
  @ApiWrappedResponse(ComplaintResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Complaint retrieved successfully')
  async get(
    @Param('id', uuidParam('id')) id: string,
  ): Promise<ComplaintResponseDto> {
    return ComplaintResponseDto.fromModel(await this.complaints.get(id));
  }

  @Patch(':id')
  @RequirePermissions(PermissionCode.ComplaintsManage)
  @ApiOperation({
    summary: 'Change the category or assign the complaint to a staff member',
  })
  @ApiWrappedResponse(ComplaintResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND, HttpStatus.UNPROCESSABLE_ENTITY)
  @ResponseMessage('Complaint updated successfully')
  async update(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: UpdateComplaintDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<ComplaintResponseDto> {
    return ComplaintResponseDto.fromModel(
      await this.complaints.update(id, dto, actor),
    );
  }

  @Post(':id/status')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.ComplaintsManage)
  @ApiOperation({
    summary: 'Move a complaint along its workflow',
    description:
      'SUBMITTED → UNDER_REVIEW → IN_PROGRESS → RESOLVED → CLOSED, or REJECTED. RESOLVED can be reopened. ' +
      'RESOLVED, CLOSED and REJECTED need resolutionNotes.',
  })
  @ApiWrappedResponse(ComplaintResponseDto)
  @ApiErrorResponses(
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  @ResponseMessage('Complaint status changed successfully')
  async changeStatus(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: ChangeComplaintStatusDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<ComplaintResponseDto> {
    return ComplaintResponseDto.fromModel(
      await this.complaints.changeStatus(id, dto, actor),
    );
  }
}
