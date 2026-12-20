/**
 * EVENT: something that happens at a date. ANNOUNCEMENT: news, a notice or an
 * organisational update; it needs no date and takes no registrations.
 */
export enum EventKind {
  Event = 'EVENT',
  Announcement = 'ANNOUNCEMENT',
}

/** The filters of the public list. */
export enum EventTiming {
  Upcoming = 'upcoming',
  Ongoing = 'ongoing',
  Past = 'past',
  Announcements = 'announcements',
  All = 'all',
}

/** What an event is about; optional (OTHER). */
export enum EventType {
  ReligiousGathering = 'RELIGIOUS_GATHERING',
  Festival = 'FESTIVAL',
  Bhajan = 'BHAJAN',
  SpiritualDiscourse = 'SPIRITUAL_DISCOURSE',
  CulturalProgramme = 'CULTURAL_PROGRAMME',
  ReligiousEducation = 'RELIGIOUS_EDUCATION',
  TempleCelebration = 'TEMPLE_CELEBRATION',
  Other = 'OTHER',
}

/**
 * FREE: anyone can come, nobody registers.
 * REGISTRATION_REQUIRED: free, but attendees must register.
 * PAID: attendees register and pay the event's price through the gateway.
 */
export enum EntryType {
  Free = 'FREE',
  RegistrationRequired = 'REGISTRATION_REQUIRED',
  Paid = 'PAID',
}

/**
 * An event is public from its creation: PUBLISHED when it is free,
 * REGISTRATION_OPEN when it takes registrations.
 *
 * REGISTRATION_OPEN ◀─open / close─▶ REGISTRATION_CLOSED
 * Any of the three ─complete (after it ended)─▶ COMPLETED
 * Any of the three ─cancel─▶ CANCELLED
 * An announcement stays PUBLISHED.
 */
export enum EventStatus {
  Published = 'PUBLISHED',
  RegistrationOpen = 'REGISTRATION_OPEN',
  RegistrationClosed = 'REGISTRATION_CLOSED',
  Completed = 'COMPLETED',
  Cancelled = 'CANCELLED',
}

/** Statuses visible on the public website (always with publishedAt set). */
export const PUBLIC_EVENT_STATUSES: readonly EventStatus[] = [
  EventStatus.Published,
  EventStatus.RegistrationOpen,
  EventStatus.RegistrationClosed,
  EventStatus.Completed,
  EventStatus.Cancelled,
];

export enum VenueType {
  Temple = 'TEMPLE',
  Custom = 'CUSTOM',
}

export enum TicketTypeStatus {
  Active = 'ACTIVE',
  Inactive = 'INACTIVE',
}

/**
 * PENDING: seats held while a paid registration awaits payment (until holdExpiresAt).
 * CONFIRMED: free registration accepted, or payment verified.
 * WAITLISTED: the event was full (free events); no seat held.
 * CANCELLED: by staff, by cancelling the event, or when a payment hold expired.
 */
export enum RegistrationStatus {
  Pending = 'PENDING',
  Confirmed = 'CONFIRMED',
  Cancelled = 'CANCELLED',
  Waitlisted = 'WAITLISTED',
}

/** Statuses that block a second registration with the same email. */
export const ACTIVE_REGISTRATION_STATUSES: readonly RegistrationStatus[] = [
  RegistrationStatus.Pending,
  RegistrationStatus.Confirmed,
  RegistrationStatus.Waitlisted,
];

export enum RegistrationPaymentStatus {
  NotRequired = 'NOT_REQUIRED',
  Pending = 'PENDING',
  Paid = 'PAID',
  Failed = 'FAILED',
}

export enum GuestType {
  MainGuest = 'MAIN_GUEST',
  ChiefGuest = 'CHIEF_GUEST',
  Speaker = 'SPEAKER',
  SpiritualLeader = 'SPIRITUAL_LEADER',
  SpecialInvitee = 'SPECIAL_INVITEE',
}

export enum EventMediaType {
  Banner = 'BANNER',
  Photo = 'PHOTO',
  Gallery = 'GALLERY',
  Promotional = 'PROMOTIONAL',
  Document = 'DOCUMENT',
  /** A poster or flyer image of the event. */
  Poster = 'POSTER',
  /** A video (teaser, recording); the media must be a VIDEO. */
  Video = 'VIDEO',
}

/**
 * How a payment attempt stands for the administrators:
 *   SUCCESSFUL    verified by the gateway: the only one counted as collected;
 *   PENDING       the attendee can still pay;
 *   FAILED        the payment failed or was never completed in time;
 *   NEEDS_REVIEW  money that could not be matched to its registration.
 */
export enum PaymentOutcome {
  Successful = 'SUCCESSFUL',
  Pending = 'PENDING',
  Failed = 'FAILED',
  NeedsReview = 'NEEDS_REVIEW',
}

/** Cancellation reason recorded when a payment hold lapses. */
export const HOLD_EXPIRED_REASON =
  'Payment not completed in time; seats released';
