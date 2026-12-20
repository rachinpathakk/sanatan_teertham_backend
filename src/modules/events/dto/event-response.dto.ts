import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { orNull, pickFields } from '../../../common/utils/dto.util';
import { PublicationStatus } from '../../../common/enums/publication-status.enum';
import type { MediaUrl } from '../../media/media.types';
import type { CheckoutDetails } from '../../payments/gateway/payment-gateway.interface';
import {
  PaymentGatewayName,
  PaymentTransactionStatus,
} from '../../payments/payments.constants';
import { CheckoutDetailsDto } from '../../donations/dto/donation-response.dto';
import {
  EntryType,
  EventMediaType,
  EventStatus,
  EventType,
  GuestType,
  RegistrationPaymentStatus,
  RegistrationStatus,
  TicketTypeStatus,
  VenueType,
  EventKind,
  PaymentOutcome,
} from '../events.enums';
import { MediaKind } from '../../media/models/media.model';
import {
  normalizeMoney,
  toMinorUnitsBig,
} from '../../../common/utils/money.util';
import type { Event } from '../models/event.model';
import type { EventGuest } from '../models/event-guest.model';
import type { EventMedia } from '../models/event-media.model';
import type { EventPaymentTransaction } from '../models/event-payment-transaction.model';
import type { EventRegistration } from '../models/event-registration.model';
import type { EventTicketType } from '../models/event-ticket-type.model';
import type { EventVenue } from '../models/event-venue.model';
import {
  isRegistrationOpen,
  isTicketOnSale,
  seatsLeft,
  paymentOutcome,
} from '../events.rules';

// --- venues, tickets, guests, media ----------------------------------------------

export class VenueTempleDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description: 'Only when the temple page is published.',
  })
  slug: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) city: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) state: string | null;
}

export class EventVenueResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: VenueType }) venueType: VenueType;
  @ApiPropertyOptional({ type: VenueTempleDto, nullable: true })
  temple: VenueTempleDto | null;
  @ApiPropertyOptional({ nullable: true, type: String }) venueName:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) address: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) city: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) district:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) state: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) country: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) postalCode:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) latitude:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) longitude:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  startDateTime: Date | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  endDateTime: Date | null;
  @ApiProperty() displayOrder: number;

  static fromModel(venue: EventVenue): EventVenueResponseDto {
    const temple = venue.temple;
    return Object.assign(new EventVenueResponseDto(), {
      id: venue.id,
      venueType: venue.venueType,
      temple: temple
        ? Object.assign(new VenueTempleDto(), {
            id: temple.id,
            name: temple.name,
            slug:
              temple.publicationStatus === PublicationStatus.Published
                ? temple.slug
                : null,
            city: orNull(temple.city),
            state: orNull(temple.state),
          })
        : null,
      venueName: orNull(venue.venueName),
      address: orNull(venue.address),
      city: orNull(venue.city),
      district: orNull(venue.district),
      state: orNull(venue.state),
      country: orNull(venue.country),
      postalCode: orNull(venue.postalCode),
      latitude: orNull(venue.latitude),
      longitude: orNull(venue.longitude),
      startDateTime: orNull(venue.startDateTime),
      endDateTime: orNull(venue.endDateTime),
      displayOrder: venue.displayOrder,
    });
  }
}

export class PublicTicketTypeDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiPropertyOptional({ nullable: true, type: String }) description:
    string | null;
  @ApiProperty({ example: '250.00', description: 'Per participant.' })
  price: string;
  @ApiProperty({ example: 'INR' }) currency: string;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  saleStartDate: Date | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  saleEndDate: Date | null;
  @ApiPropertyOptional({
    nullable: true,
    type: Number,
    description: 'Seats left of this type; null = no own limit.',
  })
  seatsLeft: number | null;
  @ApiProperty({ description: 'Within its sale window and not sold out.' })
  onSale: boolean;

  protected static fill(
    dto: PublicTicketTypeDto,
    ticket: EventTicketType,
    now: Date,
  ): void {
    Object.assign(dto, {
      id: ticket.id,
      name: ticket.name,
      description: orNull(ticket.description),
      price: ticket.price,
      currency: ticket.currency,
      saleStartDate: orNull(ticket.saleStartDate),
      saleEndDate: orNull(ticket.saleEndDate),
      seatsLeft: seatsLeft(ticket.capacity, ticket.reservedCount),
      onSale:
        isTicketOnSale(ticket, now) &&
        seatsLeft(ticket.capacity, ticket.reservedCount) !== 0,
    });
  }

  static fromModel(
    ticket: EventTicketType,
    now = new Date(),
  ): PublicTicketTypeDto {
    const dto = new PublicTicketTypeDto();
    PublicTicketTypeDto.fill(dto, ticket, now);
    return dto;
  }
}

export class TicketTypeResponseDto extends PublicTicketTypeDto {
  @ApiPropertyOptional({ nullable: true, type: Number }) capacity:
    number | null;
  @ApiProperty({
    description: 'Seats held by pending and confirmed registrations.',
  })
  reservedCount: number;
  @ApiProperty({ enum: TicketTypeStatus }) status: TicketTypeStatus;
  @ApiProperty() displayOrder: number;
  @ApiProperty({ format: 'date-time' }) createdAt: Date;
  @ApiProperty({ format: 'date-time' }) updatedAt: Date;

  static fromAdmin(ticket: EventTicketType): TicketTypeResponseDto {
    const dto = new TicketTypeResponseDto();
    PublicTicketTypeDto.fill(dto, ticket, new Date());
    return Object.assign(dto, {
      capacity: orNull(ticket.capacity),
      ...pickFields(ticket, [
        'reservedCount',
        'status',
        'displayOrder',
        'createdAt',
        'updatedAt',
      ]),
    });
  }
}

export class EventGuestResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty() designation: string;
  @ApiPropertyOptional({ nullable: true, type: String }) organisation:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) shortBio:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) photoUrl:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'uuid' })
  photoMediaId: string | null;
  @ApiProperty({ enum: GuestType }) guestType: GuestType;
  @ApiProperty() displayOrder: number;

  static fromModel(
    guest: EventGuest,
    mediaUrl: MediaUrl,
  ): EventGuestResponseDto {
    return Object.assign(new EventGuestResponseDto(), {
      ...pickFields(guest, [
        'id',
        'name',
        'designation',
        'guestType',
        'displayOrder',
      ]),
      organisation: orNull(guest.organisation),
      shortBio: orNull(guest.shortBio),
      photoUrl: mediaUrl(guest.photo),
      photoMediaId: orNull(guest.photoMediaId),
    });
  }
}

export class EventMediaResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) mediaId: string;
  @ApiProperty({ enum: EventMediaType }) mediaType: EventMediaType;
  @ApiProperty({ enum: MediaKind, description: 'IMAGE or VIDEO.' })
  kind: MediaKind;
  @ApiPropertyOptional({ nullable: true, type: String }) url: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) altText: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) caption: string | null;
  @ApiProperty() displayOrder: number;

  static fromModel(
    item: EventMedia,
    mediaUrl: MediaUrl,
  ): EventMediaResponseDto {
    return Object.assign(new EventMediaResponseDto(), {
      ...pickFields(item, ['id', 'mediaId', 'mediaType', 'displayOrder']),
      kind: item.media?.kind,
      url: mediaUrl(item.media),
      altText: item.media?.altText ?? null,
      caption: orNull(item.caption),
    });
  }
}

// --- events --------------------------------------------------------------------------

/** The lowest price on sale, compared in minor units. */
function priceOf(event: Event): {
  price: string | null;
  currency: string | null;
} {
  const [cheapest] = (event.ticketTypes ?? [])
    .filter((ticket) => ticket.status === TicketTypeStatus.Active)
    .sort((a, b) =>
      toMinorUnitsBig(a.price) < toMinorUnitsBig(b.price) ? -1 : 1,
    );
  return {
    price: cheapest ? normalizeMoney(cheapest.price) : null,
    currency: cheapest?.currency ?? null,
  };
}

export class EventSummaryDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: EventKind }) kind: EventKind;
  @ApiProperty() title: string;
  @ApiProperty() slug: string;
  @ApiPropertyOptional({ nullable: true, type: String }) shortDescription:
    string | null;
  @ApiProperty({ enum: EventType }) eventType: EventType;
  @ApiProperty({ enum: EntryType }) entryType: EntryType;
  @ApiProperty({ enum: EventStatus }) status: EventStatus;
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    format: 'date-time',
    description: 'Null only for an announcement without a date.',
  })
  startDateTime: Date | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  endDateTime: Date | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  publishedAt: Date | null;
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    example: '250.00',
    description: 'PAID events: the price per person (the lowest, if several).',
  })
  price: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, example: 'INR' })
  currency: string | null;
  @ApiProperty() registrationRequired: boolean;
  @ApiProperty({ description: 'Registrations are accepted right now.' })
  registrationOpen: boolean;
  @ApiPropertyOptional({
    nullable: true,
    type: Number,
    description: 'Seats left overall; null = no limit.',
  })
  seatsLeft: number | null;
  @ApiPropertyOptional({ nullable: true, type: String }) featuredImageUrl:
    string | null;
  @ApiProperty({ type: [EventVenueResponseDto] })
  venues: EventVenueResponseDto[];

  protected static fill(
    dto: EventSummaryDto,
    event: Event,
    mediaUrl: MediaUrl,
    now: Date,
  ): void {
    Object.assign(dto, {
      ...pickFields(event, [
        'id',
        'kind',
        'title',
        'slug',
        'eventType',
        'entryType',
        'status',
        'registrationRequired',
      ]),
      startDateTime: orNull(event.startDateTime),
      endDateTime: orNull(event.endDateTime),
      publishedAt: orNull(event.publishedAt),
      ...priceOf(event),
      shortDescription: orNull(event.shortDescription),
      registrationOpen: isRegistrationOpen(event, now),
      seatsLeft: seatsLeft(event.maxParticipants, event.reservedParticipants),
      featuredImageUrl: mediaUrl(event.featuredImage),
      venues: (event.venues ?? []).map((venue) =>
        EventVenueResponseDto.fromModel(venue),
      ),
    });
  }

  static fromModel(
    event: Event,
    mediaUrl: MediaUrl,
    now = new Date(),
  ): EventSummaryDto {
    const dto = new EventSummaryDto();
    EventSummaryDto.fill(dto, event, mediaUrl, now);
    return dto;
  }
}

export class PublicEventDetailDto extends EventSummaryDto {
  @ApiPropertyOptional({ nullable: true, type: String }) description:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  registrationStartDate: Date | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  registrationEndDate: Date | null;
  @ApiPropertyOptional({ nullable: true, type: Number }) maxParticipants:
    number | null;
  @ApiPropertyOptional({ nullable: true, type: String }) cancellationReason:
    string | null;
  @ApiProperty({
    type: [PublicTicketTypeDto],
    description: 'What is on sale (PAID): one, except on older events.',
  })
  ticketTypes: PublicTicketTypeDto[];
  @ApiProperty({ type: [EventGuestResponseDto] })
  guests: EventGuestResponseDto[];
  @ApiProperty({ type: [EventMediaResponseDto] })
  media: EventMediaResponseDto[];

  protected static fillDetail(
    dto: PublicEventDetailDto,
    event: Event,
    mediaUrl: MediaUrl,
    now: Date,
  ): void {
    EventSummaryDto.fill(dto, event, mediaUrl, now);
    Object.assign(dto, {
      description: orNull(event.description),
      registrationStartDate: orNull(event.registrationStartDate),
      registrationEndDate: orNull(event.registrationEndDate),
      maxParticipants: orNull(event.maxParticipants),
      cancellationReason: orNull(event.cancellationReason),
      guests: (event.guests ?? []).map((guest) =>
        EventGuestResponseDto.fromModel(guest, mediaUrl),
      ),
      media: (event.mediaItems ?? []).map((item) =>
        EventMediaResponseDto.fromModel(item, mediaUrl),
      ),
    });
  }

  static fromPublic(
    event: Event,
    mediaUrl: MediaUrl,
    now = new Date(),
  ): PublicEventDetailDto {
    const dto = new PublicEventDetailDto();
    PublicEventDetailDto.fillDetail(dto, event, mediaUrl, now);
    dto.ticketTypes = (event.ticketTypes ?? [])
      .filter((ticket) => ticket.status === TicketTypeStatus.Active)
      .map((ticket) => PublicTicketTypeDto.fromModel(ticket, now));
    return dto;
  }
}

export class EventResponseDto extends PublicEventDetailDto {
  @ApiProperty({
    description: 'Seats held by pending and confirmed registrations.',
  })
  reservedParticipants: number;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'uuid' })
  featuredImageMediaId: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  cancelledAt: Date | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'uuid' })
  createdBy: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'uuid' })
  updatedBy: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt: Date;
  @ApiProperty({ format: 'date-time' }) updatedAt: Date;
  @ApiProperty({
    type: [TicketTypeResponseDto],
    description: 'All ticket types, with capacity counters.',
  })
  declare ticketTypes: TicketTypeResponseDto[];

  static fromAdmin(event: Event, mediaUrl: MediaUrl): EventResponseDto {
    const dto = new EventResponseDto();
    PublicEventDetailDto.fillDetail(dto, event, mediaUrl, new Date());
    return Object.assign(dto, {
      ticketTypes: (event.ticketTypes ?? []).map((ticket) =>
        TicketTypeResponseDto.fromAdmin(ticket),
      ),
      reservedParticipants: event.reservedParticipants,
      featuredImageMediaId: orNull(event.featuredImageMediaId),
      cancelledAt: orNull(event.cancelledAt),
      createdBy: orNull(event.createdBy),
      updatedBy: orNull(event.updatedBy),
      createdAt: event.createdAt,
      updatedAt: event.updatedAt,
    });
  }
}

// --- registrations and payments -------------------------------------------------------

/** Public view of a registration: no personal details. */
export class RegistrationStatusDto {
  @ApiProperty({ format: 'uuid' }) registrationId: string;
  @ApiProperty({ example: 'REG-2027-000031' }) registrationNumber: string;
  @ApiProperty({ format: 'uuid' }) eventId: string;
  @ApiProperty({ enum: RegistrationStatus })
  registrationStatus: RegistrationStatus;
  @ApiProperty({ enum: RegistrationPaymentStatus })
  paymentStatus: RegistrationPaymentStatus;
  @ApiProperty() numberOfParticipants: number;
  @ApiPropertyOptional({ nullable: true, type: String, example: '500.00' })
  amountDue: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) currency:
    string | null;
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    format: 'date-time',
    description: 'Pay before this time or the seats are released.',
  })
  holdExpiresAt: Date | null;

  static fromModel(registration: EventRegistration): RegistrationStatusDto {
    return Object.assign(new RegistrationStatusDto(), {
      registrationId: registration.id,
      registrationNumber: registration.registrationNumber,
      eventId: registration.eventId,
      registrationStatus: registration.registrationStatus,
      paymentStatus: registration.paymentStatus,
      numberOfParticipants: registration.numberOfParticipants,
      amountDue: orNull(registration.amountDue),
      currency: orNull(registration.currency),
      holdExpiresAt:
        registration.registrationStatus === RegistrationStatus.Pending
          ? orNull(registration.holdExpiresAt)
          : null,
    });
  }
}

export class RegistrationCheckoutDto extends RegistrationStatusDto {
  @ApiPropertyOptional({
    type: CheckoutDetailsDto,
    nullable: true,
    description:
      'Paid registrations only: open the gateway checkout with these values, then call verify.',
  })
  checkout: CheckoutDetailsDto | null;

  static of(
    registration: EventRegistration,
    checkout: CheckoutDetails | null,
  ): RegistrationCheckoutDto {
    return Object.assign(
      new RegistrationCheckoutDto(),
      RegistrationStatusDto.fromModel(registration),
      {
        checkout: checkout
          ? Object.assign(new CheckoutDetailsDto(), checkout)
          : null,
      },
    );
  }
}

export class EventPaymentResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) eventRegistrationId: string;
  @ApiPropertyOptional({ nullable: true, type: String }) registrationNumber:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'uuid' })
  eventId: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) eventTitle:
    string | null;
  @ApiProperty({
    enum: PaymentOutcome,
    description:
      'Only SUCCESSFUL is money collected. FAILED includes payments never completed in time.',
  })
  outcome: PaymentOutcome;
  @ApiProperty({ enum: PaymentGatewayName }) gateway: PaymentGatewayName;
  @ApiProperty() gatewayOrderId: string;
  @ApiPropertyOptional({ nullable: true, type: String }) gatewayPaymentId:
    string | null;
  @ApiProperty() amount: string;
  @ApiProperty() currency: string;
  @ApiProperty({ enum: PaymentTransactionStatus })
  status: PaymentTransactionStatus;
  @ApiPropertyOptional({ nullable: true, type: String }) failureReason:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  verifiedAt: Date | null;
  @ApiPropertyOptional({ nullable: true, type: Object })
  gatewayMetadata: Record<string, unknown> | null;
  @ApiProperty({ format: 'date-time' }) createdAt: Date;
  @ApiProperty({ format: 'date-time' }) updatedAt: Date;

  static fromModel(
    row: EventPaymentTransaction,
    registration: EventRegistration | undefined = row.registration,
  ): EventPaymentResponseDto {
    return Object.assign(new EventPaymentResponseDto(), {
      ...pickFields(row, [
        'id',
        'eventRegistrationId',
        'gateway',
        'gatewayOrderId',
        'amount',
        'currency',
        'status',
        'createdAt',
        'updatedAt',
      ]),
      registrationNumber: orNull(registration?.registrationNumber),
      eventId: orNull(registration?.eventId),
      eventTitle: orNull(registration?.event?.title),
      outcome: paymentOutcome(row, registration),
      gatewayPaymentId: orNull(row.gatewayPaymentId),
      failureReason: orNull(row.failureReason),
      verifiedAt: orNull(row.verifiedAt),
      gatewayMetadata: orNull(row.gatewayMetadata),
    });
  }
}

export class PaymentCountDto {
  @ApiProperty({ example: 12 }) count: number;
  @ApiProperty({ example: '3000.00' }) total: string;
}

/** Event payments by outcome. Only `successful` is money collected. */
export class EventPaymentsSummaryDto {
  @ApiProperty({ example: 'INR' }) currency: string;
  @ApiProperty({ type: PaymentCountDto }) successful: PaymentCountDto;
  @ApiProperty({ type: PaymentCountDto }) pending: PaymentCountDto;
  @ApiProperty({
    type: PaymentCountDto,
    description: 'Failed, or never completed in time.',
  })
  failed: PaymentCountDto;
  @ApiProperty({
    type: PaymentCountDto,
    description:
      'Money the gateway reports that could not be matched to its registration.',
  })
  needsReview: PaymentCountDto;
}

/** Staff view of a registration, with the participant's personal details. */
export class RegistrationResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() registrationNumber: string;
  @ApiProperty({ format: 'uuid' }) eventId: string;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'uuid' })
  ticketTypeId: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) ticketTypeName:
    string | null;
  @ApiProperty() participantName: string;
  @ApiProperty() email: string;
  @ApiPropertyOptional({ nullable: true, type: String }) phone: string | null;
  @ApiProperty() numberOfParticipants: number;
  @ApiProperty({ enum: RegistrationStatus })
  registrationStatus: RegistrationStatus;
  @ApiProperty({ enum: RegistrationPaymentStatus })
  paymentStatus: RegistrationPaymentStatus;
  @ApiPropertyOptional({ nullable: true, type: String }) amountDue:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) currency:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  holdExpiresAt: Date | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  confirmedAt: Date | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  cancelledAt: Date | null;
  @ApiPropertyOptional({ nullable: true, type: String }) cancellationReason:
    string | null;
  @ApiProperty({ format: 'date-time' }) createdAt: Date;
  @ApiProperty({ format: 'date-time' }) updatedAt: Date;
  @ApiPropertyOptional({
    type: [EventPaymentResponseDto],
    description: 'Detail view only.',
  })
  payments?: EventPaymentResponseDto[];

  static fromModel(registration: EventRegistration): RegistrationResponseDto {
    return Object.assign(new RegistrationResponseDto(), {
      ...pickFields(registration, [
        'id',
        'registrationNumber',
        'eventId',
        'participantName',
        'email',
        'numberOfParticipants',
        'registrationStatus',
        'paymentStatus',
        'createdAt',
        'updatedAt',
      ]),
      ticketTypeId: orNull(registration.ticketTypeId),
      ticketTypeName: orNull(registration.ticketType?.name),
      phone: orNull(registration.phone),
      amountDue: orNull(registration.amountDue),
      currency: orNull(registration.currency),
      holdExpiresAt: orNull(registration.holdExpiresAt),
      confirmedAt: orNull(registration.confirmedAt),
      cancelledAt: orNull(registration.cancelledAt),
      cancellationReason: orNull(registration.cancellationReason),
      payments: registration.transactions?.map((row) =>
        EventPaymentResponseDto.fromModel(row, registration),
      ),
    });
  }
}
