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
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import {
  ApiErrorResponses,
  ApiWrappedResponse,
} from '../../../common/decorators/api-response.decorators';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../../common/decorators/permissions.decorator';
import { ResponseMessage } from '../../../common/decorators/response.decorators';
import { PermissionCode } from '../../../common/enums/permission.enum';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { uuidParam } from '../../../common/pipes/parse-uuid.pipe';
import {
  EventGuestResponseDto,
  EventMediaResponseDto,
} from '../dto/event-response.dto';
import {
  AddEventMediaDto,
  CreateEventGuestDto,
  UpdateEventGuestDto,
  UpdateEventMediaDto,
} from '../dto/event.dto';
import { EventDetailsService } from '../services/event-details.service';

/** Venues, ticket types, guests and media of an event. Changes need events.update. */
@ApiTags('Admin: Events')
@ApiErrorResponses(
  HttpStatus.BAD_REQUEST,
  HttpStatus.NOT_FOUND,
  HttpStatus.TOO_MANY_REQUESTS,
)
@Controller({ path: 'admin/events/:eventId', version: '1' })
export class EventDetailsAdminController {
  constructor(private readonly details: EventDetailsService) {}

  // --- venues --------------------------------------------------------------------------

  @Get('guests')
  @RequirePermissions(PermissionCode.EventsRead)
  @ApiOperation({ summary: 'List guests and speakers' })
  @ApiWrappedResponse(EventGuestResponseDto, { isArray: true })
  @ResponseMessage('Guests retrieved successfully')
  async listGuests(
    @Param('eventId', uuidParam('eventId')) eventId: string,
  ): Promise<EventGuestResponseDto[]> {
    const mediaUrl = this.details.mediaUrl;
    return (await this.details.listGuests(eventId)).map((guest) =>
      EventGuestResponseDto.fromModel(guest, mediaUrl),
    );
  }

  @Post('guests')
  @RequirePermissions(PermissionCode.EventsUpdate)
  @ApiOperation({ summary: 'Add a guest, speaker or spiritual leader' })
  @ApiWrappedResponse(EventGuestResponseDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(HttpStatus.CONFLICT, HttpStatus.UNPROCESSABLE_ENTITY)
  @ResponseMessage('Guest added successfully')
  async addGuest(
    @Param('eventId', uuidParam('eventId')) eventId: string,
    @Body() dto: CreateEventGuestDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<EventGuestResponseDto> {
    return EventGuestResponseDto.fromModel(
      await this.details.addGuest(eventId, dto, actor),
      this.details.mediaUrl,
    );
  }

  @Patch('guests/:guestId')
  @RequirePermissions(PermissionCode.EventsUpdate)
  @ApiOperation({ summary: 'Update a guest' })
  @ApiWrappedResponse(EventGuestResponseDto)
  @ApiErrorResponses(HttpStatus.CONFLICT, HttpStatus.UNPROCESSABLE_ENTITY)
  @ResponseMessage('Guest updated successfully')
  async updateGuest(
    @Param('eventId', uuidParam('eventId')) eventId: string,
    @Param('guestId', uuidParam('guestId')) guestId: string,
    @Body() dto: UpdateEventGuestDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<EventGuestResponseDto> {
    return EventGuestResponseDto.fromModel(
      await this.details.updateGuest(eventId, guestId, dto, actor),
      this.details.mediaUrl,
    );
  }

  @Delete('guests/:guestId')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.EventsUpdate)
  @ApiOperation({ summary: 'Remove a guest' })
  @ApiWrappedResponse(null)
  @ApiErrorResponses(HttpStatus.CONFLICT)
  @ResponseMessage('Guest removed successfully')
  async removeGuest(
    @Param('eventId', uuidParam('eventId')) eventId: string,
    @Param('guestId', uuidParam('guestId')) guestId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<null> {
    await this.details.removeGuest(eventId, guestId, actor);
    return null;
  }

  // --- media -------------------------------------------------------------------------------

  @Get('media')
  @RequirePermissions(PermissionCode.EventsRead)
  @ApiOperation({ summary: "List the event's media" })
  @ApiWrappedResponse(EventMediaResponseDto, { isArray: true })
  @ResponseMessage('Event media retrieved successfully')
  async listMedia(
    @Param('eventId', uuidParam('eventId')) eventId: string,
  ): Promise<EventMediaResponseDto[]> {
    const mediaUrl = this.details.mediaUrl;
    return (await this.details.listMedia(eventId)).map((item) =>
      EventMediaResponseDto.fromModel(item, mediaUrl),
    );
  }

  @Post('media')
  @RequirePermissions(PermissionCode.EventsUpdate)
  @ApiOperation({
    summary:
      'Attach a public media item (upload it first via the media library)',
  })
  @ApiWrappedResponse(EventMediaResponseDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(HttpStatus.CONFLICT, HttpStatus.UNPROCESSABLE_ENTITY)
  @ResponseMessage('Media attached successfully')
  async addMedia(
    @Param('eventId', uuidParam('eventId')) eventId: string,
    @Body() dto: AddEventMediaDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<EventMediaResponseDto> {
    return EventMediaResponseDto.fromModel(
      await this.details.addMedia(eventId, dto, actor),
      this.details.mediaUrl,
    );
  }

  @Patch('media/:itemId')
  @RequirePermissions(PermissionCode.EventsUpdate)
  @ApiOperation({
    summary: 'Update the type, caption or order of an event media item',
  })
  @ApiWrappedResponse(EventMediaResponseDto)
  @ApiErrorResponses(HttpStatus.CONFLICT, HttpStatus.UNPROCESSABLE_ENTITY)
  @ResponseMessage('Media item updated successfully')
  async updateMedia(
    @Param('eventId', uuidParam('eventId')) eventId: string,
    @Param('itemId', uuidParam('itemId')) itemId: string,
    @Body() dto: UpdateEventMediaDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<EventMediaResponseDto> {
    return EventMediaResponseDto.fromModel(
      await this.details.updateMedia(eventId, itemId, dto, actor),
      this.details.mediaUrl,
    );
  }

  @Delete('media/:itemId')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.EventsUpdate)
  @ApiOperation({
    summary: 'Detach a media item (the file stays in the media library)',
  })
  @ApiWrappedResponse(null)
  @ApiErrorResponses(HttpStatus.CONFLICT)
  @ResponseMessage('Media item removed successfully')
  async removeMedia(
    @Param('eventId', uuidParam('eventId')) eventId: string,
    @Param('itemId', uuidParam('itemId')) itemId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<null> {
    await this.details.removeMedia(eventId, itemId, actor);
    return null;
  }
}
