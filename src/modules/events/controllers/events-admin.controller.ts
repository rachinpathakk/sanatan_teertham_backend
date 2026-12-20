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
import { EventResponseDto, EventSummaryDto } from '../dto/event-response.dto';
import {
  CancelEventDto,
  CreateEventDto,
  ListEventsQueryDto,
  UpdateEventDto,
} from '../dto/event.dto';
import type { EventAction } from '../events.rules';
import { EventsService } from '../services/events.service';

@ApiTags('Admin: Events')
@ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.TOO_MANY_REQUESTS)
@Controller({ path: 'admin/events', version: '1' })
export class EventsAdminController {
  constructor(private readonly events: EventsService) {}

  @Get()
  @RequirePermissions(PermissionCode.EventsRead)
  @ApiOperation({ summary: 'List events and announcements' })
  @ApiPaginatedResponse(EventSummaryDto)
  @ResponseMessage('Events retrieved successfully')
  async list(
    @Query() query: ListEventsQueryDto,
  ): Promise<PaginatedResult<EventSummaryDto>> {
    const mediaUrl = this.events.mediaUrl;
    return (await this.events.listAdmin(query)).map((event) =>
      EventSummaryDto.fromModel(event, mediaUrl),
    );
  }

  @Post()
  @RequirePermissions(PermissionCode.EventsCreate)
  @ApiOperation({
    summary: 'Create an event or announcement',
    description:
      'On the website at once: there are no drafts. Only the title is always required; an EVENT needs its start, an ' +
      'ANNOUNCEMENT some text, a PAID event its price. The places, guests and gallery can be given in the same request. ' +
      'Registration opens at once when the entry type needs it.',
  })
  @ApiWrappedResponse(EventResponseDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(HttpStatus.CONFLICT, HttpStatus.UNPROCESSABLE_ENTITY)
  @ResponseMessage('Event created successfully')
  async create(
    @Body() dto: CreateEventDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<EventResponseDto> {
    return EventResponseDto.fromAdmin(
      await this.events.create(dto, actor),
      this.events.mediaUrl,
    );
  }

  @Get(':id')
  @RequirePermissions(PermissionCode.EventsRead)
  @ApiOperation({
    summary: 'Get an event with its places, price, guests and gallery',
  })
  @ApiWrappedResponse(EventResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Event retrieved successfully')
  async get(
    @Param('id', uuidParam('id')) id: string,
  ): Promise<EventResponseDto> {
    return EventResponseDto.fromAdmin(
      await this.events.getAdmin(id),
      this.events.mediaUrl,
    );
  }

  @Patch(':id')
  @RequirePermissions(PermissionCode.EventsUpdate)
  @ApiOperation({
    summary: 'Update an event',
    description:
      'Not after COMPLETED/CANCELLED. The entry type cannot change once someone has registered.',
  })
  @ApiWrappedResponse(EventResponseDto)
  @ApiErrorResponses(
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  @ResponseMessage('Event updated successfully')
  async update(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: UpdateEventDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<EventResponseDto> {
    return EventResponseDto.fromAdmin(
      await this.events.update(id, dto, actor),
      this.events.mediaUrl,
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.EventsDelete)
  @ApiOperation({
    summary:
      'Delete an event or announcement without registrations (otherwise cancel it)',
  })
  @ApiWrappedResponse(null)
  @ApiErrorResponses(HttpStatus.NOT_FOUND, HttpStatus.CONFLICT)
  @ResponseMessage('Event deleted successfully')
  async delete(
    @Param('id', uuidParam('id')) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<null> {
    await this.events.delete(id, actor);
    return null;
  }

  @Post(':id/open-registration')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.EventsPublish)
  @ApiOperation({
    summary:
      'Accept registrations again (it opens by itself when the event is created)',
  })
  @ApiWrappedResponse(EventResponseDto)
  @ApiErrorResponses(
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  @ResponseMessage('Registration opened')
  openRegistration(
    @Param('id', uuidParam('id')) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<EventResponseDto> {
    return this.transition(id, 'openRegistration', actor);
  }

  @Post(':id/close-registration')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.EventsPublish)
  @ApiOperation({ summary: 'Stop accepting registrations' })
  @ApiWrappedResponse(EventResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND, HttpStatus.CONFLICT)
  @ResponseMessage('Registration closed')
  closeRegistration(
    @Param('id', uuidParam('id')) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<EventResponseDto> {
    return this.transition(id, 'closeRegistration', actor);
  }

  @Post(':id/complete')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.EventsPublish)
  @ApiOperation({
    summary:
      'Mark an event that has ended as COMPLETED (open holds and the waiting list are cancelled)',
  })
  @ApiWrappedResponse(EventResponseDto)
  @ApiErrorResponses(
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  @ResponseMessage('Event completed')
  complete(
    @Param('id', uuidParam('id')) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<EventResponseDto> {
    return this.transition(id, 'complete', actor);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.EventsCancel)
  @ApiOperation({
    summary: 'Cancel an event with a public reason',
    description:
      'All active registrations are cancelled. Refunds of paid registrations are handled outside this system.',
  })
  @ApiWrappedResponse(EventResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND, HttpStatus.CONFLICT)
  @ResponseMessage('Event cancelled')
  async cancel(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: CancelEventDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<EventResponseDto> {
    return EventResponseDto.fromAdmin(
      await this.events.cancel(id, dto.reason, actor),
      this.events.mediaUrl,
    );
  }

  private async transition(
    id: string,
    action: Exclude<EventAction, 'cancel'>,
    actor: AuthenticatedUser,
  ): Promise<EventResponseDto> {
    return EventResponseDto.fromAdmin(
      await this.events.changeStatus(id, action, actor),
      this.events.mediaUrl,
    );
  }
}
