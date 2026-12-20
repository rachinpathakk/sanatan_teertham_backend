import { ErrorCode } from '../../common/constants/error-codes';
import {
  EntryType,
  EventStatus,
  PaymentOutcome,
  RegistrationStatus,
  TicketTypeStatus,
} from './events.enums';
import { PaymentTransactionStatus } from '../payments/payments.constants';
import {
  assertEventDates,
  assertEventTransition,
  initialStatus,
  paymentOutcome,
  isRegistrationOpen,
  isTicketOnSale,
  seatsLeft,
} from './events.rules';

const now = new Date('2027-03-10T10:00:00Z');
const hours = (h: number) => new Date(now.getTime() + h * 3_600_000);

describe('isRegistrationOpen', () => {
  const open = { status: EventStatus.RegistrationOpen, endDateTime: hours(48) };

  it('needs status REGISTRATION_OPEN', () => {
    expect(isRegistrationOpen(open, now)).toBe(true);
    expect(
      isRegistrationOpen({ ...open, status: EventStatus.Published }, now),
    ).toBe(false);
    expect(
      isRegistrationOpen(
        { ...open, status: EventStatus.RegistrationClosed },
        now,
      ),
    ).toBe(false);
  });

  it('respects the registration window', () => {
    expect(
      isRegistrationOpen({ ...open, registrationStartDate: hours(1) }, now),
    ).toBe(false);
    expect(
      isRegistrationOpen({ ...open, registrationEndDate: hours(-1) }, now),
    ).toBe(false);
    expect(
      isRegistrationOpen(
        {
          ...open,
          registrationStartDate: hours(-1),
          registrationEndDate: hours(1),
        },
        now,
      ),
    ).toBe(true);
  });

  it('closes once the event has ended', () => {
    expect(isRegistrationOpen({ ...open, endDateTime: hours(-1) }, now)).toBe(
      false,
    );
  });
});

describe('isTicketOnSale', () => {
  it('needs an ACTIVE ticket inside its sale window', () => {
    expect(isTicketOnSale({ status: TicketTypeStatus.Active }, now)).toBe(true);
    expect(isTicketOnSale({ status: TicketTypeStatus.Inactive }, now)).toBe(
      false,
    );
    expect(
      isTicketOnSale(
        { status: TicketTypeStatus.Active, saleStartDate: hours(1) },
        now,
      ),
    ).toBe(false);
    expect(
      isTicketOnSale(
        { status: TicketTypeStatus.Active, saleEndDate: hours(-1) },
        now,
      ),
    ).toBe(false);
  });
});

describe('seatsLeft', () => {
  it('is null without a limit and never negative', () => {
    expect(seatsLeft(null, 5)).toBeNull();
    expect(seatsLeft(undefined, 5)).toBeNull();
    expect(seatsLeft(10, 4)).toBe(6);
    expect(seatsLeft(10, 12)).toBe(0);
  });
});

describe('initialStatus', () => {
  it('publishes at once, taking registrations when they are needed', () => {
    expect(initialStatus(EntryType.Free)).toBe(EventStatus.Published);
    expect(initialStatus(EntryType.RegistrationRequired)).toBe(
      EventStatus.RegistrationOpen,
    );
    expect(initialStatus(EntryType.Paid)).toBe(EventStatus.RegistrationOpen);
  });
});

describe('paymentOutcome', () => {
  const pending = {
    registrationStatus: RegistrationStatus.Pending,
    holdExpiresAt: hours(1),
  };
  it.each([
    [PaymentTransactionStatus.Success, pending, PaymentOutcome.Successful],
    [PaymentTransactionStatus.Created, pending, PaymentOutcome.Pending],
    [PaymentTransactionStatus.Authorized, pending, PaymentOutcome.Pending],
    [PaymentTransactionStatus.Failed, pending, PaymentOutcome.Failed],
    [
      PaymentTransactionStatus.RequiresReview,
      pending,
      PaymentOutcome.NeedsReview,
    ],
    // Never completed: the hold lapsed, or the registration was cancelled.
    [
      PaymentTransactionStatus.Created,
      { ...pending, holdExpiresAt: hours(-1) },
      PaymentOutcome.Failed,
    ],
    [
      PaymentTransactionStatus.Created,
      { registrationStatus: RegistrationStatus.Cancelled },
      PaymentOutcome.Failed,
    ],
  ])('%s is %s', (status, registration, outcome) => {
    expect(paymentOutcome({ status }, registration, now)).toBe(outcome);
  });
});

describe('assertEventTransition', () => {
  it('returns the next status for allowed actions', () => {
    expect(
      assertEventTransition(EventStatus.Published, 'openRegistration'),
    ).toBe(EventStatus.RegistrationOpen);
    expect(
      assertEventTransition(EventStatus.RegistrationOpen, 'closeRegistration'),
    ).toBe(EventStatus.RegistrationClosed);
    expect(
      assertEventTransition(EventStatus.RegistrationClosed, 'complete'),
    ).toBe(EventStatus.Completed);
    expect(assertEventTransition(EventStatus.RegistrationOpen, 'cancel')).toBe(
      EventStatus.Cancelled,
    );
  });

  it.each([
    [EventStatus.Completed, 'cancel'],
    [EventStatus.Cancelled, 'openRegistration'],
    [EventStatus.Published, 'closeRegistration'],
    [EventStatus.Completed, 'complete'],
  ] as const)(
    'rejects %s -> %s with 409 INVALID_STATE_TRANSITION',
    (from, action) => {
      expect(() => assertEventTransition(from, action)).toThrow(
        expect.objectContaining({
          errorCode: ErrorCode.InvalidStateTransition,
        }),
      );
    },
  );
});

describe('assertEventDates', () => {
  const valid = {
    startDateTime: hours(24),
    endDateTime: hours(30),
    registrationStartDate: null,
    registrationEndDate: null,
  };

  it('accepts consistent dates', () => {
    expect(() => assertEventDates(valid)).not.toThrow();
    expect(() =>
      assertEventDates({
        ...valid,
        registrationStartDate: now,
        registrationEndDate: hours(20),
      }),
    ).not.toThrow();
  });

  it('needs no end, but then registration closes by the start', () => {
    const open = { ...valid, endDateTime: null };
    expect(() => assertEventDates(open)).not.toThrow();
    expect(() =>
      assertEventDates({ ...open, registrationEndDate: hours(25) }),
    ).toThrow(/registrationEndDate/);
    expect(() => assertEventDates({ ...valid, startDateTime: null })).toThrow(
      /startDateTime/,
    );
  });

  it('rejects an end before the start, and registration closing after the event', () => {
    expect(() =>
      assertEventDates({ ...valid, endDateTime: hours(24) }),
    ).toThrow(/endDateTime/);
    expect(() =>
      assertEventDates({
        ...valid,
        registrationStartDate: hours(5),
        registrationEndDate: hours(4),
      }),
    ).toThrow(/registrationEndDate/);
    expect(() =>
      assertEventDates({ ...valid, registrationEndDate: hours(31) }),
    ).toThrow(/registrationEndDate/);
  });
});
