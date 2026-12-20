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
import { Throttle } from '@nestjs/throttler';

import { PUBLIC_FORM_THROTTLE } from '../../../common/constants/throttle.constants';
import {
  ApiErrorResponses,
  ApiPaginatedResponse,
  ApiWrappedResponse,
} from '../../../common/decorators/api-response.decorators';
import { Public } from '../../../common/decorators/public.decorator';
import { ResponseMessage } from '../../../common/decorators/response.decorators';
import { SlugParamPipe } from '../../../common/pipes/slug-param.pipe';
import { uuidParam } from '../../../common/pipes/parse-uuid.pipe';
import type { PaginatedResult } from '../../../common/utils/pagination.util';
import {
  EventSummaryDto,
  PublicEventDetailDto,
  RegistrationCheckoutDto,
  RegistrationStatusDto,
} from '../dto/event-response.dto';
import {
  CreateRegistrationDto,
  PublicListEventsQueryDto,
  VerifyRegistrationPaymentDto,
} from '../dto/event.dto';
import { EventPaymentsService } from '../services/event-payments.service';
import { EventRegistrationsService } from '../services/event-registrations.service';
import { EventsService } from '../services/events.service';

/** The public website: events and announcements, and registration without an account. */
@ApiTags('Events')
@Public()
@ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.TOO_MANY_REQUESTS)
@Controller({ path: 'events', version: '1' })
export class EventsPublicController {
  constructor(
    private readonly events: EventsService,
    private readonly registrations: EventRegistrationsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Events and announcements; filter with when' })
  @ApiPaginatedResponse(EventSummaryDto)
  @ResponseMessage('Events retrieved successfully')
  async list(
    @Query() query: PublicListEventsQueryDto,
  ): Promise<PaginatedResult<EventSummaryDto>> {
    const mediaUrl = this.events.mediaUrl;
    return (await this.events.listPublic(query)).map((event) =>
      EventSummaryDto.fromModel(event, mediaUrl),
    );
  }

  @Get(':slug')
  @ApiOperation({
    summary:
      'An event or announcement with its places, price, guests and gallery',
  })
  @ApiWrappedResponse(PublicEventDetailDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Event retrieved successfully')
  async get(
    @Param('slug', SlugParamPipe) slug: string,
  ): Promise<PublicEventDetailDto> {
    return PublicEventDetailDto.fromPublic(
      await this.events.getPublicBySlug(slug),
      this.events.mediaUrl,
    );
  }

  @Post(':slug/registrations')
  @Throttle(PUBLIC_FORM_THROTTLE)
  @ApiOperation({
    summary: 'Register for an event',
    description:
      'Free events: CONFIRMED at once, or WAITLISTED when full. Paid events: PENDING with seats held until ' +
      'holdExpiresAt; open the returned checkout and send its result to POST /event-registrations/{id}/verify. ' +
      'One active registration per email per event.',
  })
  @ApiWrappedResponse(RegistrationCheckoutDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.UNPROCESSABLE_ENTITY,
    HttpStatus.BAD_GATEWAY,
    HttpStatus.SERVICE_UNAVAILABLE,
  )
  @ResponseMessage('Registration received')
  async register(
    @Param('slug', SlugParamPipe) slug: string,
    @Body() dto: CreateRegistrationDto,
  ): Promise<RegistrationCheckoutDto> {
    const { registration, checkout } = await this.registrations.register(
      slug,
      dto,
    );
    return RegistrationCheckoutDto.of(registration, checkout);
  }
}

@ApiTags('Events')
@Public()
@ApiErrorResponses(
  HttpStatus.BAD_REQUEST,
  HttpStatus.NOT_FOUND,
  HttpStatus.TOO_MANY_REQUESTS,
)
@Controller({ path: 'event-registrations', version: '1' })
export class EventRegistrationsPublicController {
  constructor(
    private readonly registrations: EventRegistrationsService,
    private readonly payments: EventPaymentsService,
  ) {}

  @Get(':id/status')
  @ApiOperation({ summary: 'Status of a registration (no personal details)' })
  @ApiWrappedResponse(RegistrationStatusDto)
  @ResponseMessage('Registration status retrieved successfully')
  async status(
    @Param('id', uuidParam('id')) id: string,
  ): Promise<RegistrationStatusDto> {
    return RegistrationStatusDto.fromModel(
      await this.registrations.getPublicStatus(id),
    );
  }

  @Post(':id/checkout')
  @HttpCode(HttpStatus.OK)
  @Throttle(PUBLIC_FORM_THROTTLE)
  @ApiOperation({
    summary:
      'Checkout details again for a PENDING paid registration (before its hold expires)',
  })
  @ApiWrappedResponse(RegistrationCheckoutDto)
  @ApiErrorResponses(HttpStatus.CONFLICT, HttpStatus.SERVICE_UNAVAILABLE)
  @ResponseMessage('Checkout details retrieved')
  async checkout(
    @Param('id', uuidParam('id')) id: string,
  ): Promise<RegistrationCheckoutDto> {
    const { registration, checkout } =
      await this.registrations.checkoutAgain(id);
    return RegistrationCheckoutDto.of(registration, checkout);
  }

  @Post(':id/verify')
  @HttpCode(HttpStatus.OK)
  @Throttle(PUBLIC_FORM_THROTTLE)
  @ApiOperation({
    summary: 'Verify the checkout result of a paid registration',
    description:
      'The signature is checked and the payment fetched from the gateway. The registration is CONFIRMED only for ' +
      'a captured payment of the exact amount.',
  })
  @ApiWrappedResponse(RegistrationStatusDto)
  @ApiErrorResponses(
    HttpStatus.UNPROCESSABLE_ENTITY,
    HttpStatus.BAD_GATEWAY,
    HttpStatus.SERVICE_UNAVAILABLE,
  )
  @ResponseMessage('Payment verified')
  async verify(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: VerifyRegistrationPaymentDto,
  ): Promise<RegistrationStatusDto> {
    return RegistrationStatusDto.fromModel(
      await this.payments.verifyCheckout(id, dto),
    );
  }
}
