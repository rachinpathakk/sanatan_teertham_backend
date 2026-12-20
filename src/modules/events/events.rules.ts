import { HttpStatus } from '@nestjs/common';

import { ErrorCode } from '../../common/constants/error-codes';
import { AppException } from '../../common/exceptions/app.exception';
import {
  EntryType,
  EventStatus,
  TicketTypeStatus,
  EventMediaType,
  PaymentOutcome,
  RegistrationStatus,
} from './events.enums';
import { PaymentTransactionStatus } from '../payments/payments.constants';
import { MediaKind } from '../media/models/media.model';

/** Pure event rules, shared by services and response DTOs (and unit-tested on their own). */

export interface RegistrationWindow {
  status: EventStatus;
  registrationStartDate?: Date | null;
  registrationEndDate?: Date | null;
  startDateTime?: Date | null;
  endDateTime?: Date | null;
}

/** When registration must stop at the latest: the end, or the start when no end is given. */
export function eventEnd(event: {
  startDateTime?: Date | null;
  endDateTime?: Date | null;
}): Date {
  return event.endDateTime ?? event.startDateTime ?? new Date(0);
}

/** Registrations are accepted: status REGISTRATION_OPEN, inside the registration window, before the event is over. */
export function isRegistrationOpen(
  event: RegistrationWindow,
  now: Date,
): boolean {
  if (event.status !== EventStatus.RegistrationOpen) return false;
  if (event.registrationStartDate && now < event.registrationStartDate)
    return false;
  if (event.registrationEndDate && now > event.registrationEndDate)
    return false;
  return now < eventEnd(event);
}

export function isTicketOnSale(
  ticket: {
    status: TicketTypeStatus;
    saleStartDate?: Date | null;
    saleEndDate?: Date | null;
  },
  now: Date,
): boolean {
  if (ticket.status !== TicketTypeStatus.Active) return false;
  if (ticket.saleStartDate && now < ticket.saleStartDate) return false;
  return !(ticket.saleEndDate && now > ticket.saleEndDate);
}

/** Seats left, or null when there is no limit. */
export function seatsLeft(
  capacity: number | null | undefined,
  reserved: number,
): number | null {
  return capacity === null || capacity === undefined
    ? null
    : Math.max(capacity - reserved, 0);
}

/** Public at once: taking registrations, or simply announced when it is free. */
export function initialStatus(entryType: EntryType): EventStatus {
  return entryType === EntryType.Free
    ? EventStatus.Published
    : EventStatus.RegistrationOpen;
}

/** How a file is filed in an event's gallery. */
export function galleryTypeOf(kind: MediaKind): EventMediaType {
  return kind === MediaKind.Video
    ? EventMediaType.Video
    : EventMediaType.Gallery;
}

/** Statuses an event may move to with each lifecycle action. */
export const EVENT_TRANSITIONS: Record<
  'openRegistration' | 'closeRegistration' | 'complete' | 'cancel',
  { from: EventStatus[]; to: EventStatus }
> = {
  openRegistration: {
    from: [EventStatus.Published, EventStatus.RegistrationClosed],
    to: EventStatus.RegistrationOpen,
  },
  closeRegistration: {
    from: [EventStatus.RegistrationOpen],
    to: EventStatus.RegistrationClosed,
  },
  complete: {
    from: [
      EventStatus.Published,
      EventStatus.RegistrationOpen,
      EventStatus.RegistrationClosed,
    ],
    to: EventStatus.Completed,
  },
  cancel: {
    from: [
      EventStatus.Published,
      EventStatus.RegistrationOpen,
      EventStatus.RegistrationClosed,
    ],
    to: EventStatus.Cancelled,
  },
};

export type EventAction = keyof typeof EVENT_TRANSITIONS;

export function assertEventTransition(
  current: EventStatus,
  action: EventAction,
): EventStatus {
  const transition = EVENT_TRANSITIONS[action];
  if (!transition.from.includes(current)) {
    throw new AppException(
      HttpStatus.CONFLICT,
      ErrorCode.InvalidStateTransition,
      `Cannot ${action.replace(/[A-Z]/g, (c) => ` ${c.toLowerCase()}`)} an event whose status is ${current}`,
    );
  }
  return transition.to;
}

/** How a payment attempt stands now (paymentOutcomeSql is the same rule in SQL). */
export function paymentOutcome(
  attempt: { status: PaymentTransactionStatus },
  registration:
    | { registrationStatus: RegistrationStatus; holdExpiresAt?: Date | null }
    | null
    | undefined,
  now = new Date(),
): PaymentOutcome {
  switch (attempt.status) {
    case PaymentTransactionStatus.Success:
      return PaymentOutcome.Successful;
    case PaymentTransactionStatus.RequiresReview:
      return PaymentOutcome.NeedsReview;
    case PaymentTransactionStatus.Authorized:
      return PaymentOutcome.Pending;
    case PaymentTransactionStatus.Created:
      return registration?.registrationStatus === RegistrationStatus.Pending &&
        !(registration.holdExpiresAt && registration.holdExpiresAt <= now)
        ? PaymentOutcome.Pending
        : PaymentOutcome.Failed;
    default:
      return PaymentOutcome.Failed;
  }
}

/** paymentOutcome() over a payment and its registration, by table alias. */
export const paymentOutcomeSql = (
  payment: string,
  registration: string,
): string => `CASE
  WHEN ${payment}.status = 'SUCCESS' THEN 'SUCCESSFUL'
  WHEN ${payment}.status = 'REQUIRES_REVIEW' THEN 'NEEDS_REVIEW'
  WHEN ${payment}.status = 'AUTHORIZED' THEN 'PENDING'
  WHEN ${payment}.status = 'CREATED' AND ${registration}.registration_status = 'PENDING'
       AND (${registration}.hold_expires_at IS NULL OR ${registration}.hold_expires_at > now()) THEN 'PENDING'
  ELSE 'FAILED' END`;

export function eventRuleViolation(
  message: string,
  code = ErrorCode.BusinessRuleViolation,
): AppException {
  return new AppException(HttpStatus.UNPROCESSABLE_ENTITY, code, message);
}

/** Date consistency of an event (also enforced by CHECK constraints). */
export function assertEventDates(dates: {
  startDateTime: Date | null;
  endDateTime: Date | null;
  registrationStartDate: Date | null;
  registrationEndDate: Date | null;
}): void {
  if (dates.endDateTime && !dates.startDateTime)
    throw eventRuleViolation('endDateTime needs a startDateTime');
  if (
    dates.startDateTime &&
    dates.endDateTime &&
    dates.endDateTime <= dates.startDateTime
  ) {
    throw eventRuleViolation('endDateTime must be after startDateTime');
  }
  if (
    dates.registrationStartDate &&
    dates.registrationEndDate &&
    dates.registrationEndDate <= dates.registrationStartDate
  ) {
    throw eventRuleViolation(
      'registrationEndDate must be after registrationStartDate',
    );
  }
  if (
    dates.registrationEndDate &&
    dates.startDateTime &&
    dates.registrationEndDate > eventEnd(dates)
  ) {
    throw eventRuleViolation(
      'registrationEndDate must not be after the event ends',
    );
  }
}
