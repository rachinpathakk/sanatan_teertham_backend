import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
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
  EventPaymentResponseDto,
  EventPaymentsSummaryDto,
  RegistrationResponseDto,
} from '../dto/event-response.dto';
import {
  CancelRegistrationDto,
  EventPaymentsSummaryQueryDto,
  ListEventPaymentsQueryDto,
  ListRegistrationsQueryDto,
} from '../dto/event.dto';
import { EventPaymentsService } from '../services/event-payments.service';
import { EventRegistrationsService } from '../services/event-registrations.service';

@ApiTags('Admin: Event registrations')
@ApiErrorResponses(
  HttpStatus.BAD_REQUEST,
  HttpStatus.NOT_FOUND,
  HttpStatus.TOO_MANY_REQUESTS,
)
@Controller({ path: 'admin/events/:eventId', version: '1' })
export class EventRegistrationsAdminController {
  constructor(private readonly registrations: EventRegistrationsService) {}

  @Get('registrations')
  @RequirePermissions(PermissionCode.EventRegistrationsRead)
  @ApiOperation({ summary: 'List registrations (participant personal data)' })
  @ApiPaginatedResponse(RegistrationResponseDto)
  @ResponseMessage('Registrations retrieved successfully')
  async list(
    @Param('eventId', uuidParam('eventId')) eventId: string,
    @Query() query: ListRegistrationsQueryDto,
  ): Promise<PaginatedResult<RegistrationResponseDto>> {
    return (await this.registrations.list(eventId, query)).map((row) =>
      RegistrationResponseDto.fromModel(row),
    );
  }

  @Get('registrations/:registrationId')
  @RequirePermissions(PermissionCode.EventRegistrationsRead)
  @ApiOperation({ summary: 'Get a registration with its payment attempts' })
  @ApiWrappedResponse(RegistrationResponseDto)
  @ResponseMessage('Registration retrieved successfully')
  async get(
    @Param('eventId', uuidParam('eventId')) eventId: string,
    @Param('registrationId', uuidParam('registrationId'))
    registrationId: string,
  ): Promise<RegistrationResponseDto> {
    return RegistrationResponseDto.fromModel(
      await this.registrations.get(eventId, registrationId),
    );
  }

  @Post('registrations/:registrationId/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.EventRegistrationsManage)
  @ApiOperation({
    summary: 'Cancel a registration and free its seats',
    description:
      'Refunds of paid registrations are handled outside this system (flagged in the audit log).',
  })
  @ApiWrappedResponse(RegistrationResponseDto)
  @ApiErrorResponses(HttpStatus.CONFLICT)
  @ResponseMessage('Registration cancelled')
  async cancel(
    @Param('eventId', uuidParam('eventId')) eventId: string,
    @Param('registrationId', uuidParam('registrationId'))
    registrationId: string,
    @Body() dto: CancelRegistrationDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<RegistrationResponseDto> {
    return RegistrationResponseDto.fromModel(
      await this.registrations.cancel(
        eventId,
        registrationId,
        dto.reason,
        actor,
      ),
    );
  }

  @Post('registrations/:registrationId/promote')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.EventRegistrationsManage)
  @ApiOperation({
    summary: 'Confirm a WAITLISTED registration if seats are free',
  })
  @ApiWrappedResponse(RegistrationResponseDto)
  @ApiErrorResponses(HttpStatus.CONFLICT)
  @ResponseMessage('Registration confirmed from the waiting list')
  async promote(
    @Param('eventId', uuidParam('eventId')) eventId: string,
    @Param('registrationId', uuidParam('registrationId'))
    registrationId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<RegistrationResponseDto> {
    return RegistrationResponseDto.fromModel(
      await this.registrations.promote(eventId, registrationId, actor),
    );
  }

  @Post('release-expired-holds')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.EventRegistrationsManage)
  @ApiOperation({
    summary:
      'Release seats of unpaid registrations whose payment hold has expired',
    description:
      'Also done automatically whenever someone registers for the event.',
  })
  @ResponseMessage('Expired holds released')
  async releaseExpiredHolds(
    @Param('eventId', uuidParam('eventId')) eventId: string,
  ): Promise<{ released: number }> {
    return { released: await this.registrations.releaseExpiredHolds(eventId) };
  }
}

@ApiTags('Admin: Event registrations')
@ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.TOO_MANY_REQUESTS)
@Controller({ path: 'admin/event-payments', version: '1' })
export class EventPaymentsAdminController {
  constructor(private readonly payments: EventPaymentsService) {}

  @Get()
  @RequirePermissions(PermissionCode.EventPaymentsRead)
  @ApiOperation({
    summary: 'List event payment attempts (separate from donations)',
  })
  @ApiPaginatedResponse(EventPaymentResponseDto)
  @ResponseMessage('Event payments retrieved successfully')
  async list(
    @Query() query: ListEventPaymentsQueryDto,
  ): Promise<PaginatedResult<EventPaymentResponseDto>> {
    return (await this.payments.list(query)).map((row) =>
      EventPaymentResponseDto.fromModel(row),
    );
  }

  @Get('summary')
  @RequirePermissions(PermissionCode.EventPaymentsRead)
  @ApiOperation({
    summary: 'Successful, pending and failed event payments, with totals',
    description:
      'Of one event (eventId) or of all. Only successful payments, verified by the gateway, are money collected.',
  })
  @ApiWrappedResponse(EventPaymentsSummaryDto)
  @ResponseMessage('Event payment summary retrieved successfully')
  summary(
    @Query() query: EventPaymentsSummaryQueryDto,
  ): Promise<EventPaymentsSummaryDto> {
    return this.payments.summary(query.eventId);
  }

  @Get(':id')
  @RequirePermissions(PermissionCode.EventPaymentsRead)
  @ApiOperation({ summary: 'Get an event payment attempt' })
  @ApiWrappedResponse(EventPaymentResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Event payment retrieved successfully')
  async get(
    @Param('id', uuidParam('id')) id: string,
  ): Promise<EventPaymentResponseDto> {
    return EventPaymentResponseDto.fromModel(await this.payments.get(id));
  }
}
