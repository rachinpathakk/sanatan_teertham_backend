import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import {
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

import { PatchType } from '../../../common/dto/patch-type';
import { SearchQueryDto } from '../../../common/dto/sort-query.dto';
import {
  IsMoneyAmount,
  IsPhone,
  IsSlug,
  OptionalNotNull,
  Trim,
  TrimLowercase,
} from '../../../common/validators/validation.decorators';
import { VerifyGatewayPaymentDto } from '../../payments/dto/verify-payment.dto';
import {
  EntryType,
  EventStatus,
  EventType,
  GuestType,
  RegistrationPaymentStatus,
  RegistrationStatus,
  EventKind,
  EventTiming,
  PaymentOutcome,
} from '../events.enums';

/** Most participants one registration may cover. */
export const MAX_PARTICIPANTS_PER_REGISTRATION = 20;
export const MAX_TICKET_PRICE = '1000000.00';

// --- events ----------------------------------------------------------------------

export class EventGuestInputDto {
  @ApiProperty({ maxLength: 200 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @ApiProperty({ maxLength: 200, example: 'Kathavachak' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  designation: string;

  @ApiPropertyOptional({ enum: GuestType, default: GuestType.SpecialInvitee })
  @OptionalNotNull()
  @IsEnum(GuestType)
  guestType?: GuestType;
}

/**
 * An event or an announcement. Only the title is always required; an EVENT also
 * needs its start, an ANNOUNCEMENT some text, and a PAID event its price. It is
 * on the website as soon as it is created.
 */
export class CreateEventDto {
  @ApiPropertyOptional({
    enum: EventKind,
    default: EventKind.Event,
    description:
      'EVENT happens at a date. ANNOUNCEMENT is news or a notice, with or without a date. Cannot be changed later.',
  })
  @OptionalNotNull()
  @IsEnum(EventKind)
  kind?: EventKind;

  @ApiProperty({ maxLength: 200, example: 'Ram Navami Utsav 2027' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @ApiPropertyOptional({ maxLength: 500, nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(500)
  shortDescription?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(200_000)
  description?: string | null;

  @ApiPropertyOptional({
    enum: EventType,
    default: EventType.Other,
    description: 'What it is about.',
  })
  @OptionalNotNull()
  @IsEnum(EventType)
  eventType?: EventType;

  @ApiPropertyOptional({
    enum: EntryType,
    default: EntryType.Free,
    description:
      'FREE: no registration. REGISTRATION_REQUIRED: free with registration. PAID: registration and payment of price. ' +
      'Registration opens at once. Cannot change once someone has registered.',
  })
  @OptionalNotNull()
  @IsEnum(EntryType)
  entryType?: EntryType;

  @ApiPropertyOptional({
    example: '250.00',
    nullable: true,
    type: String,
    description:
      'Per person, in the organisation currency; required for PAID and only for it. A change applies to new registrations.',
  })
  @IsOptional()
  @IsMoneyAmount({ max: MAX_TICKET_PRICE })
  price?: string | null;

  @ApiPropertyOptional({
    format: 'date-time',
    nullable: true,
    type: String,
    example: '2027-04-15T05:30:00+05:30',
    description: 'Required for an EVENT.',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  startDateTime?: string | null;

  @ApiPropertyOptional({
    format: 'date-time',
    nullable: true,
    type: String,
    description:
      'After startDateTime. Without it the event counts as over at the end of its day.',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  endDateTime?: string | null;

  @ApiPropertyOptional({
    format: 'date-time',
    nullable: true,
    type: String,
    description: 'The last moment to register; not after the event.',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  registrationEndDate?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    type: Number,
    minimum: 1,
    description: 'Places when registration is needed; null = no limit.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  maxParticipants?: number | null;

  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    description: 'The temples of the trust where it takes place.',
  })
  @OptionalNotNull()
  @IsArray()
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  templeIds?: string[];

  @ApiPropertyOptional({
    maxLength: 200,
    nullable: true,
    type: String,
    example: 'Town Hall',
    description: 'Another place, instead of or besides the temples.',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(200)
  locationName?: string | null;

  @ApiPropertyOptional({
    maxLength: 500,
    nullable: true,
    type: String,
    description: 'The address of locationName.',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(500)
  locationAddress?: string | null;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'The main image: a public image from the media library.',
  })
  @IsOptional()
  @IsUUID('4')
  featuredImageMediaId?: string | null;

  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    description:
      'More photos or videos. Later changes: /admin/events/:eventId/media.',
  })
  @OptionalNotNull()
  @IsArray()
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  galleryMediaIds?: string[];

  @ApiPropertyOptional({
    type: [EventGuestInputDto],
    description:
      'Guests and speakers. Later changes: /admin/events/:eventId/guests.',
  })
  @OptionalNotNull()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => EventGuestInputDto)
  guests?: EventGuestInputDto[];
}

/** Omitted fields stay as they are; templeIds replaces the temples. */
export class UpdateEventDto extends PatchType(
  OmitType(CreateEventDto, ['kind', 'galleryMediaIds', 'guests'] as const),
) {}

export class CancelEventDto {
  @ApiProperty({
    maxLength: 2000,
    description: 'Shown on the public event page.',
  })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  reason: string;
}

const EVENT_SORT_FIELDS = ['date', 'createdAt', 'title'] as const;

export class ListEventsQueryDto extends SearchQueryDto {
  @ApiPropertyOptional({ enum: EventTiming, default: EventTiming.All })
  @IsOptional()
  @IsEnum(EventTiming)
  when: EventTiming = EventTiming.All;

  @ApiPropertyOptional({ enum: EventStatus })
  @IsOptional()
  @IsEnum(EventStatus)
  status?: EventStatus;

  @ApiPropertyOptional({ enum: EventType })
  @IsOptional()
  @IsEnum(EventType)
  eventType?: EventType;

  @ApiPropertyOptional({ enum: EntryType })
  @IsOptional()
  @IsEnum(EntryType)
  entryType?: EntryType;

  @ApiPropertyOptional({
    enum: EVENT_SORT_FIELDS,
    default: 'date',
    description:
      'date: the start, or the publication of an announcement without a date.',
  })
  @IsOptional()
  @IsIn(EVENT_SORT_FIELDS)
  sortBy: (typeof EVENT_SORT_FIELDS)[number] = 'date';
}

export class PublicListEventsQueryDto extends SearchQueryDto {
  @ApiPropertyOptional({
    enum: EventTiming,
    default: EventTiming.All,
    description:
      'upcoming: not started yet (soonest first); ongoing: happening now; past: over (latest first); ' +
      'announcements: news and notices (newest first); all: everything, latest first.',
  })
  @IsOptional()
  @IsEnum(EventTiming)
  when: EventTiming = EventTiming.All;

  @ApiPropertyOptional({ enum: EventType })
  @IsOptional()
  @IsEnum(EventType)
  eventType?: EventType;

  @ApiPropertyOptional({ enum: EntryType })
  @IsOptional()
  @IsEnum(EntryType)
  entryType?: EntryType;

  @ApiPropertyOptional({
    description: 'Only events held at this (published) temple.',
  })
  @IsOptional()
  @TrimLowercase()
  @IsSlug()
  templeSlug?: string;
}

// --- guests and media --------------------------------------------------------------

export class CreateEventGuestDto {
  @ApiProperty({ maxLength: 200 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @ApiProperty({ maxLength: 200 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  designation: string;

  @ApiPropertyOptional({ maxLength: 200, nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(200)
  organisation?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(5000)
  shortBio?: string | null;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'A public image.',
  })
  @IsOptional()
  @IsUUID('4')
  photoMediaId?: string | null;

  @ApiPropertyOptional({ enum: GuestType, default: GuestType.SpecialInvitee })
  @OptionalNotNull()
  @IsEnum(GuestType)
  guestType?: GuestType;

  @ApiPropertyOptional({ default: 0 })
  @OptionalNotNull()
  @IsInt()
  @Min(0)
  @Max(10000)
  displayOrder?: number;
}

export class UpdateEventGuestDto extends PatchType(CreateEventGuestDto) {}

export class AddEventMediaDto {
  @ApiProperty({
    format: 'uuid',
    description: 'A public image or video from the media library.',
  })
  @IsUUID('4')
  mediaId: string;

  @ApiPropertyOptional({ maxLength: 300, nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(300)
  caption?: string | null;

  @ApiPropertyOptional({ default: 0 })
  @OptionalNotNull()
  @IsInt()
  @Min(0)
  @Max(10000)
  displayOrder?: number;
}

export class UpdateEventMediaDto extends PatchType(
  OmitType(AddEventMediaDto, ['mediaId'] as const),
) {}

// --- registrations -------------------------------------------------------------------

export class CreateRegistrationDto {
  @ApiProperty({ maxLength: 200 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  participantName: string;

  @ApiProperty({
    maxLength: 254,
    description: 'One active registration per email per event.',
  })
  @TrimLowercase()
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsPhone()
  phone?: string;

  @ApiPropertyOptional({
    default: 1,
    minimum: 1,
    maximum: MAX_PARTICIPANTS_PER_REGISTRATION,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_PARTICIPANTS_PER_REGISTRATION)
  numberOfParticipants?: number;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Only for a paid event of an earlier version with several ticket types; otherwise leave it out.',
  })
  @IsOptional()
  @IsUUID('4')
  ticketTypeId?: string;
}

export class VerifyRegistrationPaymentDto extends VerifyGatewayPaymentDto {}

export class ListRegistrationsQueryDto extends SearchQueryDto {
  @ApiPropertyOptional({ enum: RegistrationStatus })
  @IsOptional()
  @IsEnum(RegistrationStatus)
  registrationStatus?: RegistrationStatus;

  @ApiPropertyOptional({ enum: RegistrationPaymentStatus })
  @IsOptional()
  @IsEnum(RegistrationPaymentStatus)
  paymentStatus?: RegistrationPaymentStatus;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  ticketTypeId?: string;
}

export class CancelRegistrationDto {
  @ApiProperty({ maxLength: 500 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason: string;
}

export class EventPaymentsSummaryQueryDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'One event; all events when omitted.',
  })
  @IsOptional()
  @IsUUID('4')
  eventId?: string;
}

export class ListEventPaymentsQueryDto extends SearchQueryDto {
  @ApiPropertyOptional({ enum: PaymentOutcome })
  @IsOptional()
  @IsEnum(PaymentOutcome)
  outcome?: PaymentOutcome;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  eventId?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Created at or after.',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  from?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Created at or before.',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  to?: string;
}
