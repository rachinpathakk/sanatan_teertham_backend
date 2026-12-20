import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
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
  AddTempleFacilityDto,
  AddTempleMediaDto,
  CreateTemplePolicyDto,
  ReorderTempleMediaDto,
  CreateTempleScheduleDto,
  UpdateTempleFacilityDto,
  UpdateTempleMediaDto,
  UpdateTemplePolicyDto,
  UpdateTempleScheduleDto,
} from '../dto/temple-details.dto';
import {
  ChangeDevelopmentStatusDto,
  ChangeVisitorStatusDto,
  CreateTempleDto,
  ListTemplesQueryDto,
  UpdateTempleDto,
} from '../dto/temple.dto';
import {
  TempleFacilityResponseDto,
  TempleMediaResponseDto,
  TemplePolicyResponseDto,
  TempleResponseDto,
  TempleScheduleResponseDto,
} from '../dto/temple-response.dto';
import { TempleDetailsService } from '../services/temple-details.service';
import { TempleMediaService } from '../services/temple-media.service';
import { TempleStatusService } from '../services/temple-status.service';
import { TemplesService } from '../services/temples.service';

@ApiTags('Admin: Temples')
@ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.TOO_MANY_REQUESTS)
@Controller({ path: 'admin/temples', version: '1' })
export class TemplesAdminController {
  constructor(
    private readonly temples: TemplesService,
    private readonly details: TempleDetailsService,
    private readonly gallery: TempleMediaService,
    private readonly statuses: TempleStatusService,
  ) {}

  @Get()
  @RequirePermissions(PermissionCode.TemplesRead)
  @ApiOperation({
    summary:
      'List temples (all are public; legacy DRAFT/ARCHIVED records included)',
    description:
      'Filter by view (under-development, completed, open, temporarily-closed), developmentStatus and operationalStatus.',
  })
  @ApiPaginatedResponse(TempleResponseDto)
  @ResponseMessage('Temples retrieved successfully')
  async list(
    @Query() query: ListTemplesQueryDto,
  ): Promise<PaginatedResult<TempleResponseDto>> {
    return (await this.temples.listAdmin(query)).map((t) =>
      TempleResponseDto.fromAdmin(t, this.temples.mediaUrl),
    );
  }

  @Post()
  @RequirePermissions(PermissionCode.TemplesManage)
  @ApiOperation({
    summary: 'Create a temple (public immediately)',
    description:
      'Only the name is required. Temples are registered once the trust owns the land. ' +
      'It starts LAND_PURCHASED / NOT_OPEN unless other statuses are given (an existing temple can be added as COMPLETED / OPEN).',
  })
  @ApiWrappedResponse(TempleResponseDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(HttpStatus.CONFLICT, HttpStatus.UNPROCESSABLE_ENTITY)
  @ResponseMessage('Temple created successfully')
  async create(
    @Body() dto: CreateTempleDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TempleResponseDto> {
    return TempleResponseDto.fromAdmin(
      await this.temples.create(dto, actor),
      this.temples.mediaUrl,
    );
  }

  @Get(':id')
  @RequirePermissions(PermissionCode.TemplesRead)
  @ApiOperation({ summary: 'Get a temple' })
  @ApiWrappedResponse(TempleResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Temple retrieved successfully')
  async get(
    @Param('id', uuidParam('id')) id: string,
  ): Promise<TempleResponseDto> {
    return TempleResponseDto.fromAdmin(
      await this.temples.getAdmin(id),
      this.temples.mediaUrl,
    );
  }

  @Patch(':id')
  @RequirePermissions(PermissionCode.TemplesManage)
  @ApiOperation({
    summary: "Update a temple's basic information",
    description:
      'Name, description, address, contact and main image. The statuses, development plan and budget have their own endpoints.',
  })
  @ApiWrappedResponse(TempleResponseDto)
  @ApiErrorResponses(
    HttpStatus.NOT_FOUND,
    HttpStatus.FORBIDDEN,
    HttpStatus.CONFLICT,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  @ResponseMessage('Temple updated successfully')
  async update(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: UpdateTempleDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TempleResponseDto> {
    return TempleResponseDto.fromAdmin(
      await this.temples.update(id, dto, actor),
      this.temples.mediaUrl,
    );
  }

  @Post(':id/development-status')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.TempleProgressManage)
  @ApiOperation({
    summary: "Change a temple's development status",
    description:
      'LAND_PURCHASED, WORK_STARTED, ON_HOLD, UNDER_RENOVATION or COMPLETED, in any order. Never changes the visitor ' +
      'status. The description, effective date and expected date are shown on the temple page; the first two are required ' +
      'for ON_HOLD and UNDER_RENOVATION. Send the same status again to correct its explanation. Earlier statuses are ' +
      'kept in the audit log.',
  })
  @ApiWrappedResponse(TempleResponseDto)
  @ApiErrorResponses(
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  @ResponseMessage('Development status updated successfully')
  async changeDevelopmentStatus(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: ChangeDevelopmentStatusDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TempleResponseDto> {
    return TempleResponseDto.fromAdmin(
      await this.statuses.changeDevelopmentStatus(id, dto, actor),
      this.temples.mediaUrl,
    );
  }

  @Post(':id/visitor-status')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.TemplesChangeStatus)
  @ApiOperation({
    summary: 'Change whether visitors can come to the temple',
    description:
      'NOT_OPEN, OPEN, TEMPORARILY_CLOSED or PERMANENTLY_CLOSED. Independent of the development stage: completing ' +
      'the building does not open the temple. A closed status needs closureReason (shown publicly); ' +
      'expectedReopeningDate is only for TEMPORARILY_CLOSED. Also updates the closure details of a closed temple.',
  })
  @ApiWrappedResponse(TempleResponseDto)
  @ApiErrorResponses(
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  @ResponseMessage('Visitor status updated successfully')
  async changeVisitorStatus(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: ChangeVisitorStatusDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TempleResponseDto> {
    return TempleResponseDto.fromAdmin(
      await this.statuses.changeVisitorStatus(id, dto, actor),
      this.temples.mediaUrl,
    );
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.TemplesChangeStatus)
  @ApiOperation({
    summary: 'Make an ARCHIVED temple of an earlier version public again',
    description:
      'Temples have no drafts: they are public once created. A no-op for a temple that is already public.',
  })
  @ApiWrappedResponse(TempleResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Temple restored successfully')
  async restore(
    @Param('id', uuidParam('id')) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TempleResponseDto> {
    return TempleResponseDto.fromAdmin(
      await this.temples.restore(id, actor),
      this.temples.mediaUrl,
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.TemplesDelete)
  @ApiOperation({
    summary:
      'Permanently delete a temple that nothing references (SUPER_ADMIN)',
    description:
      'Needs temples.delete, which ordinary temple admins do not have. A temple with milestones, updates, expenses, ' +
      'events or other records cannot be deleted (409): mark it PERMANENTLY_CLOSED instead.',
  })
  @ApiWrappedResponse(null)
  @ApiErrorResponses(HttpStatus.NOT_FOUND, HttpStatus.CONFLICT)
  @ResponseMessage('Temple deleted successfully')
  async delete(
    @Param('id', uuidParam('id')) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<null> {
    await this.temples.delete(id, actor);
    return null;
  }

  // --- facilities at the temple ----------------------------------------------------

  @Get(':id/facilities')
  @RequirePermissions(PermissionCode.TemplesRead)
  @ApiOperation({ summary: "List the temple's facilities" })
  @ApiWrappedResponse(TempleFacilityResponseDto, { isArray: true })
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Temple facilities retrieved successfully')
  async listFacilities(
    @Param('id', uuidParam('id')) id: string,
  ): Promise<TempleFacilityResponseDto[]> {
    return (await this.details.listFacilities(id)).map((link) =>
      TempleFacilityResponseDto.fromModel(link),
    );
  }

  @Post(':id/facilities')
  @RequirePermissions(PermissionCode.TemplesManage)
  @ApiOperation({ summary: 'Add a catalogue facility to the temple' })
  @ApiWrappedResponse(TempleFacilityResponseDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  @ResponseMessage('Facility added successfully')
  async addFacility(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: AddTempleFacilityDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TempleFacilityResponseDto> {
    return TempleFacilityResponseDto.fromModel(
      await this.details.addFacility(id, dto, actor),
    );
  }

  @Patch(':id/facilities/:linkId')
  @RequirePermissions(PermissionCode.TemplesManage)
  @ApiOperation({
    summary: "Update a facility's availability and details at the temple",
  })
  @ApiWrappedResponse(TempleFacilityResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Facility updated successfully')
  async updateFacility(
    @Param('id', uuidParam('id')) id: string,
    @Param('linkId', uuidParam('linkId')) linkId: string,
    @Body() dto: UpdateTempleFacilityDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TempleFacilityResponseDto> {
    return TempleFacilityResponseDto.fromModel(
      await this.details.updateFacility(id, linkId, dto, actor),
    );
  }

  @Delete(':id/facilities/:linkId')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.TemplesManage)
  @ApiOperation({ summary: 'Remove a facility from the temple' })
  @ApiWrappedResponse(null)
  @ApiErrorResponses(HttpStatus.NOT_FOUND, HttpStatus.CONFLICT)
  @ResponseMessage('Facility removed successfully')
  async removeFacility(
    @Param('id', uuidParam('id')) id: string,
    @Param('linkId', uuidParam('linkId')) linkId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<null> {
    await this.details.removeFacility(id, linkId, actor);
    return null;
  }

  // --- the gallery ---------------------------------------------------------------
  // The guard asks only for temples.read: the service requires temples.manage or
  // temple_progress.manage.

  @Get(':id/media')
  @RequirePermissions(PermissionCode.TemplesRead)
  @ApiOperation({
    summary:
      "The temple's gallery: its photos and videos and those of its facilities and rules, public or not",
  })
  @ApiWrappedResponse(TempleMediaResponseDto, { isArray: true })
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Temple media retrieved successfully')
  async listMedia(
    @Param('id', uuidParam('id')) id: string,
  ): Promise<TempleMediaResponseDto[]> {
    return (await this.gallery.list(id)).map((item) =>
      TempleMediaResponseDto.fromAdmin(item, this.gallery.mediaUrl),
    );
  }

  @Post(':id/media')
  @RequirePermissions(PermissionCode.TemplesRead)
  @ApiOperation({
    summary: 'Add a photo or video to the gallery',
    description:
      'Upload the file first (POST /admin/media for images, /admin/media/videos for videos), then add its id. It is shown ' +
      'on the temple, or on one facility or rule. Needs temples.manage or temple_progress.manage (403 otherwise). ' +
      'The main image of the temple is its mainImageMediaId (PATCH /admin/temples/:id).',
  })
  @ApiWrappedResponse(TempleMediaResponseDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  @ResponseMessage('Media item added successfully')
  async addMedia(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: AddTempleMediaDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TempleMediaResponseDto> {
    return TempleMediaResponseDto.fromAdmin(
      await this.gallery.add(id, dto, actor),
      this.gallery.mediaUrl,
    );
  }

  @Put(':id/media/order')
  @RequirePermissions(PermissionCode.TemplesRead)
  @ApiOperation({ summary: "Reorder the temple's own gallery" })
  @ApiWrappedResponse(TempleMediaResponseDto, { isArray: true })
  @ApiErrorResponses(HttpStatus.UNPROCESSABLE_ENTITY)
  @ResponseMessage('Gallery reordered successfully')
  async reorderMedia(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: ReorderTempleMediaDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TempleMediaResponseDto[]> {
    return (await this.gallery.reorder(id, dto.itemIds, actor)).map((item) =>
      TempleMediaResponseDto.fromAdmin(item, this.gallery.mediaUrl),
    );
  }

  @Patch(':id/media/:itemId')
  @RequirePermissions(PermissionCode.TemplesRead)
  @ApiOperation({
    summary:
      'Change the caption, order, visibility or place (temple, facility, rule) of a gallery item',
  })
  @ApiWrappedResponse(TempleMediaResponseDto)
  @ApiErrorResponses(
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  @ResponseMessage('Media item updated successfully')
  async updateMedia(
    @Param('id', uuidParam('id')) id: string,
    @Param('itemId', uuidParam('itemId')) itemId: string,
    @Body() dto: UpdateTempleMediaDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TempleMediaResponseDto> {
    return TempleMediaResponseDto.fromAdmin(
      await this.gallery.update(id, itemId, dto, actor),
      this.gallery.mediaUrl,
    );
  }

  @Delete(':id/media/:itemId')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.TemplesRead)
  @ApiOperation({
    summary: 'Remove a media item (the file stays in the media library)',
  })
  @ApiWrappedResponse(null)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Media item removed successfully')
  async removeMedia(
    @Param('id', uuidParam('id')) id: string,
    @Param('itemId', uuidParam('itemId')) itemId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<null> {
    await this.gallery.remove(id, itemId, actor);
    return null;
  }

  // --- policies --------------------------------------------------------------------

  @Get(':id/policies')
  @RequirePermissions(PermissionCode.TemplesRead)
  @ApiOperation({
    summary: "List the temple's visitor policies (all statuses)",
  })
  @ApiWrappedResponse(TemplePolicyResponseDto, { isArray: true })
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Temple policies retrieved successfully')
  async listPolicies(
    @Param('id', uuidParam('id')) id: string,
  ): Promise<TemplePolicyResponseDto[]> {
    return (await this.details.listPolicies(id)).map((policy) =>
      TemplePolicyResponseDto.fromModel(policy),
    );
  }

  @Post(':id/policies')
  @RequirePermissions(PermissionCode.TemplesManage)
  @ApiOperation({ summary: 'Add a visitor policy' })
  @ApiWrappedResponse(TemplePolicyResponseDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Policy created successfully')
  async createPolicy(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: CreateTemplePolicyDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TemplePolicyResponseDto> {
    return TemplePolicyResponseDto.fromModel(
      await this.details.createPolicy(id, dto, actor),
    );
  }

  @Patch(':id/policies/:policyId')
  @RequirePermissions(PermissionCode.TemplesManage)
  @ApiOperation({ summary: 'Update a visitor policy' })
  @ApiWrappedResponse(TemplePolicyResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Policy updated successfully')
  async updatePolicy(
    @Param('id', uuidParam('id')) id: string,
    @Param('policyId', uuidParam('policyId')) policyId: string,
    @Body() dto: UpdateTemplePolicyDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TemplePolicyResponseDto> {
    return TemplePolicyResponseDto.fromModel(
      await this.details.updatePolicy(id, policyId, dto, actor),
    );
  }

  @Delete(':id/policies/:policyId')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.TemplesManage)
  @ApiOperation({ summary: 'Delete a visitor policy' })
  @ApiWrappedResponse(null)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Policy deleted successfully')
  async deletePolicy(
    @Param('id', uuidParam('id')) id: string,
    @Param('policyId', uuidParam('policyId')) policyId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<null> {
    await this.details.deletePolicy(id, policyId, actor);
    return null;
  }

  // --- recurring schedules ------------------------------------------------------------

  @Get(':id/schedules')
  @RequirePermissions(PermissionCode.TemplesRead)
  @ApiOperation({ summary: "List the temple's recurring schedules" })
  @ApiWrappedResponse(TempleScheduleResponseDto, { isArray: true })
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Temple schedules retrieved successfully')
  async listSchedules(
    @Param('id', uuidParam('id')) id: string,
  ): Promise<TempleScheduleResponseDto[]> {
    return (await this.details.listSchedules(id)).map((schedule) =>
      TempleScheduleResponseDto.fromModel(schedule),
    );
  }

  @Post(':id/schedules')
  @RequirePermissions(PermissionCode.TemplesManage)
  @ApiOperation({ summary: 'Add a recurring (daily or weekly) activity' })
  @ApiWrappedResponse(TempleScheduleResponseDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(HttpStatus.NOT_FOUND, HttpStatus.UNPROCESSABLE_ENTITY)
  @ResponseMessage('Schedule created successfully')
  async createSchedule(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: CreateTempleScheduleDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TempleScheduleResponseDto> {
    return TempleScheduleResponseDto.fromModel(
      await this.details.createSchedule(id, dto, actor),
    );
  }

  @Patch(':id/schedules/:scheduleId')
  @RequirePermissions(PermissionCode.TemplesManage)
  @ApiOperation({ summary: 'Update a recurring activity' })
  @ApiWrappedResponse(TempleScheduleResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND, HttpStatus.UNPROCESSABLE_ENTITY)
  @ResponseMessage('Schedule updated successfully')
  async updateSchedule(
    @Param('id', uuidParam('id')) id: string,
    @Param('scheduleId', uuidParam('scheduleId')) scheduleId: string,
    @Body() dto: UpdateTempleScheduleDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TempleScheduleResponseDto> {
    return TempleScheduleResponseDto.fromModel(
      await this.details.updateSchedule(id, scheduleId, dto, actor),
    );
  }

  @Delete(':id/schedules/:scheduleId')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.TemplesManage)
  @ApiOperation({ summary: 'Delete a recurring activity' })
  @ApiWrappedResponse(null)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Schedule deleted successfully')
  async deleteSchedule(
    @Param('id', uuidParam('id')) id: string,
    @Param('scheduleId', uuidParam('scheduleId')) scheduleId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<null> {
    await this.details.deleteSchedule(id, scheduleId, actor);
    return null;
  }
}
