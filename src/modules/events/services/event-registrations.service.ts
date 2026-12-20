import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import {
  Op,
  UniqueConstraintError,
  type Transaction,
  type WhereOptions,
} from 'sequelize';

import { ErrorCode } from '../../../common/constants/error-codes';
import {
  AppException,
  ResourceConflictException,
  ResourceNotFoundException,
} from '../../../common/exceptions/app.exception';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { multiplyMoney } from '../../../common/utils/money.util';
import { PaginatedResult } from '../../../common/utils/pagination.util';
import { andWhere, searchWhere } from '../../../common/utils/query.util';
import {
  paymentsConfig,
  type PaymentsConfig,
} from '../../../config/payments.config';
import {
  DocumentNumberService,
  DocumentNumberType,
} from '../../../database/document-number.service';
import { TransactionManager } from '../../../database/transaction.manager';
import { AuditService } from '../../audit/services/audit.service';
import type { CheckoutDetails } from '../../payments/gateway/payment-gateway.interface';
import type {
  CreateRegistrationDto,
  ListRegistrationsQueryDto,
} from '../dto/event.dto';
import {
  ACTIVE_REGISTRATION_STATUSES,
  EntryType,
  EventStatus,
  PUBLIC_EVENT_STATUSES,
  RegistrationPaymentStatus,
  RegistrationStatus,
  TicketTypeStatus,
} from '../events.enums';
import {
  eventRuleViolation,
  isRegistrationOpen,
  isTicketOnSale,
} from '../events.rules';
import { Event } from '../models/event.model';
import { EventPaymentTransaction } from '../models/event-payment-transaction.model';
import { EventRegistration } from '../models/event-registration.model';
import { EventTicketType } from '../models/event-ticket-type.model';
import { EventCapacityService } from './event-capacity.service';
import { EventPaymentsService } from './event-payments.service';

const ENTITY = 'EventRegistration';

/** Statuses in which staff may still promote someone from the waiting list. */
const PROMOTION_EVENT_STATUSES = [
  EventStatus.Published,
  EventStatus.RegistrationOpen,
  EventStatus.RegistrationClosed,
];

function registrationNotOpen(): AppException {
  return new AppException(
    HttpStatus.UNPROCESSABLE_ENTITY,
    ErrorCode.RegistrationNotOpen,
    'Registration for this event is not open',
  );
}

/**
 * Event registrations.
 *
 * Public registration (no account) runs in one transaction: lapsed payment
 * holds are released, then seats are taken with conditional UPDATEs (see
 * EventCapacityService), then the registration row is inserted; the partial
 * unique index on (event, email) rejects a second active registration. For a
 * full free event the registration is WAITLISTED; a full paid event or ticket
 * type is refused. Paid registrations stay PENDING, holding their seats until
 * EVENT_REGISTRATION_HOLD_MINUTES pass, and are confirmed only by a verified
 * payment (EventPaymentsService).
 */
@Injectable()
export class EventRegistrationsService {
  constructor(
    @InjectModel(Event) private readonly eventModel: typeof Event,
    @InjectModel(EventRegistration)
    private readonly registrationModel: typeof EventRegistration,
    @InjectModel(EventTicketType)
    private readonly ticketModel: typeof EventTicketType,
    private readonly capacity: EventCapacityService,
    private readonly payments: EventPaymentsService,
    private readonly numbers: DocumentNumberService,
    private readonly transactions: TransactionManager,
    private readonly audit: AuditService,
    @Inject(paymentsConfig.KEY)
    private readonly paymentSettings: PaymentsConfig,
  ) {}

  // --- public ------------------------------------------------------------------------------

  async register(
    slug: string,
    dto: CreateRegistrationDto,
  ): Promise<{
    registration: EventRegistration;
    checkout: CheckoutDetails | null;
  }> {
    const event = await this.eventModel.findOne({
      where: {
        slug,
        status: { [Op.in]: [...PUBLIC_EVENT_STATUSES] },
        publishedAt: { [Op.ne]: null },
      },
    });
    if (!event) throw new ResourceNotFoundException('Event not found');
    if (!isRegistrationOpen(event, new Date())) throw registrationNotOpen();

    const count = dto.numberOfParticipants ?? 1;
    const paid = event.entryType === EntryType.Paid;
    if (!paid && dto.ticketTypeId) {
      throw eventRuleViolation(
        'This event has no ticket types',
        ErrorCode.TicketTypeNotAllowed,
      );
    }
    const ticketTypeId = paid
      ? (dto.ticketTypeId ?? (await this.onlyTicketOf(event.id)))
      : null;
    if (paid) this.payments.assertGatewayReady();
    await this.assertNotRegistered(event.id, dto.email);

    let registration: EventRegistration;
    try {
      registration = await this.transactions.run(async (transaction) => {
        await this.capacity.releaseExpiredHolds(event.id, transaction);
        let price: string | null = null;
        let currency: string | null = null;
        if (ticketTypeId) {
          const ticket = await this.capacity.reserveTicketSeats(
            event.id,
            ticketTypeId,
            count,
            true,
            transaction,
          );
          if (!ticket)
            throw await this.ticketRefusal(event.id, ticketTypeId, transaction);
          price = ticket.price;
          currency = ticket.currency;
        }
        const seated = await this.capacity.reserveEventSeats(
          event.id,
          count,
          [EventStatus.RegistrationOpen],
          transaction,
        );
        if (!seated) {
          const current = await this.eventModel.findByPk(event.id, {
            attributes: ['status'],
            transaction,
          });
          if (current?.status !== EventStatus.RegistrationOpen)
            throw registrationNotOpen();
          if (paid)
            throw new ResourceConflictException(
              'The event is full',
              ErrorCode.EventFull,
            );
        }

        const now = new Date();
        const status = paid
          ? RegistrationStatus.Pending
          : seated
            ? RegistrationStatus.Confirmed
            : RegistrationStatus.Waitlisted;
        const registrationNumber = await this.numbers.next(
          DocumentNumberType.EventRegistration,
          transaction,
        );
        const created = await this.registrationModel.create(
          {
            registrationNumber,
            eventId: event.id,
            ticketTypeId,
            participantName: dto.participantName,
            email: dto.email,
            phone: dto.phone ?? null,
            numberOfParticipants: count,
            registrationStatus: status,
            paymentStatus: paid
              ? RegistrationPaymentStatus.Pending
              : RegistrationPaymentStatus.NotRequired,
            amountDue: price ? multiplyMoney(price, count) : null,
            currency,
            holdExpiresAt: paid
              ? new Date(
                  now.getTime() +
                    this.paymentSettings.registrationHoldMinutes * 60_000,
                )
              : null,
            confirmedAt: status === RegistrationStatus.Confirmed ? now : null,
          },
          { transaction },
        );
        await this.audit.record(
          {
            action: 'event_registration.created',
            entityType: ENTITY,
            entityId: created.id,
            changes: {
              registrationNumber,
              registrationStatus: status,
              numberOfParticipants: count,
            },
            metadata: { eventId: event.id },
            actor: null,
          },
          transaction,
        );
        return created;
      });
    } catch (error) {
      throw this.translateDuplicate(error);
    }

    if (!paid) return { registration, checkout: null };
    try {
      return {
        registration,
        checkout: await this.payments.createOrder(registration),
      };
    } catch (error) {
      await this.cancelSeatHolder(
        registration.id,
        'The payment could not be started',
        null,
      );
      throw error;
    }
  }

  async getPublicStatus(id: string): Promise<EventRegistration> {
    const registration = await this.registrationModel.findByPk(id);
    if (!registration)
      throw new ResourceNotFoundException('Registration not found');
    return registration;
  }

  async checkoutAgain(
    id: string,
  ): Promise<{ registration: EventRegistration; checkout: CheckoutDetails }> {
    const registration = await this.getPublicStatus(id);
    if (registration.holdExpiresAt && registration.holdExpiresAt < new Date()) {
      throw new AppException(
        HttpStatus.CONFLICT,
        ErrorCode.InvalidStateTransition,
        'The payment window has expired; please register again',
      );
    }
    return {
      registration,
      checkout: await this.payments.existingCheckout(registration),
    };
  }

  // --- staff ----------------------------------------------------------------------------------

  async list(
    eventId: string,
    query: ListRegistrationsQueryDto,
  ): Promise<PaginatedResult<EventRegistration>> {
    await this.assertEventExists(eventId);
    const where: WhereOptions<EventRegistration> = { eventId };
    if (query.registrationStatus)
      where.registrationStatus = query.registrationStatus;
    if (query.paymentStatus) where.paymentStatus = query.paymentStatus;
    if (query.ticketTypeId) where.ticketTypeId = query.ticketTypeId;
    const { rows, count } = await this.registrationModel.findAndCountAll({
      where: andWhere<EventRegistration>(
        where,
        searchWhere<EventRegistration>(
          ['participantName', 'email', 'registrationNumber', 'phone'],
          query.search,
        ),
      ),
      include: [
        {
          model: EventTicketType,
          as: 'ticketType',
          attributes: ['id', 'name'],
        },
      ],
      offset: query.offset,
      limit: query.limit,
      order: [
        ['createdAt', query.sortOrder],
        ['id', 'ASC'],
      ],
    });
    return PaginatedResult.of(rows, count, query.page, query.limit);
  }

  async get(eventId: string, id: string): Promise<EventRegistration> {
    const registration = await this.registrationModel.findOne({
      where: { id, eventId },
      include: [
        {
          model: EventTicketType,
          as: 'ticketType',
          attributes: ['id', 'name'],
        },
        {
          model: EventPaymentTransaction,
          as: 'transactions',
          separate: true,
          order: [['createdAt', 'ASC']],
        },
      ],
    });
    if (!registration)
      throw new ResourceNotFoundException('Registration not found');
    return registration;
  }

  /** Cancels a registration and frees its seats. Refunds of paid ones happen outside this system. */
  async cancel(
    eventId: string,
    id: string,
    reason: string,
    actor: AuthenticatedUser,
  ): Promise<EventRegistration> {
    await this.assertEventExists(eventId);
    await this.cancelSeatHolder(id, reason, actor, eventId);
    return this.get(eventId, id);
  }

  /** Confirms a WAITLISTED registration when seats have become free (free events). */
  async promote(
    eventId: string,
    id: string,
    actor: AuthenticatedUser,
  ): Promise<EventRegistration> {
    await this.transactions.run(async (transaction) => {
      const registration = await this.lock(eventId, id, transaction);
      if (registration.registrationStatus !== RegistrationStatus.Waitlisted) {
        throw new AppException(
          HttpStatus.CONFLICT,
          ErrorCode.InvalidStateTransition,
          'Only a WAITLISTED registration can be promoted',
        );
      }
      await this.capacity.releaseExpiredHolds(eventId, transaction);
      const seated = await this.capacity.reserveEventSeats(
        eventId,
        registration.numberOfParticipants,
        PROMOTION_EVENT_STATUSES,
        transaction,
      );
      if (!seated)
        throw new ResourceConflictException(
          'There are not enough free seats',
          ErrorCode.EventFull,
        );
      registration.registrationStatus = RegistrationStatus.Confirmed;
      registration.confirmedAt = new Date();
      await registration.save({ transaction });
      await this.audit.record(
        {
          action: 'event_registration.promoted',
          entityType: ENTITY,
          entityId: id,
          changes: {
            registrationStatus: {
              from: RegistrationStatus.Waitlisted,
              to: RegistrationStatus.Confirmed,
            },
          },
          actor,
        },
        transaction,
      );
    });
    return this.get(eventId, id);
  }

  async releaseExpiredHolds(eventId: string): Promise<number> {
    await this.assertEventExists(eventId);
    return this.transactions.run((transaction) =>
      this.capacity.releaseExpiredHolds(eventId, transaction),
    );
  }

  // --- helpers ---------------------------------------------------------------------------------

  private async cancelSeatHolder(
    id: string,
    reason: string,
    actor: AuthenticatedUser | null,
    eventId?: string,
  ): Promise<void> {
    await this.transactions.run(async (transaction) => {
      const registration = eventId
        ? await this.lock(eventId, id, transaction)
        : await this.registrationModel.findByPk(id, {
            transaction,
            lock: transaction.LOCK.UPDATE,
          });
      if (!registration)
        throw new ResourceNotFoundException('Registration not found');
      const from = registration.registrationStatus;
      if (!ACTIVE_REGISTRATION_STATUSES.includes(from)) {
        throw new AppException(
          HttpStatus.CONFLICT,
          ErrorCode.InvalidStateTransition,
          `The registration is already ${from}`,
        );
      }
      if (
        from === RegistrationStatus.Pending ||
        from === RegistrationStatus.Confirmed
      ) {
        await this.capacity.releaseSeats(
          registration.eventId,
          registration.ticketTypeId ?? null,
          registration.numberOfParticipants,
          transaction,
        );
      }
      registration.set({
        registrationStatus: RegistrationStatus.Cancelled,
        cancelledAt: new Date(),
        cancellationReason: reason,
      });
      await registration.save({ transaction });
      await this.audit.record(
        {
          action: 'event_registration.cancelled',
          entityType: ENTITY,
          entityId: id,
          changes: {
            registrationStatus: { from, to: RegistrationStatus.Cancelled },
          },
          metadata: {
            reason,
            ...(registration.paymentStatus === RegistrationPaymentStatus.Paid
              ? { refundToHandleOutsideSystem: true }
              : {}),
          },
          actor,
        },
        transaction,
      );
    });
  }

  private async assertNotRegistered(
    eventId: string,
    email: string,
  ): Promise<void> {
    const existing = await this.registrationModel.count({
      where: {
        eventId,
        email,
        registrationStatus: { [Op.in]: [...ACTIVE_REGISTRATION_STATUSES] },
      },
    });
    if (existing > 0) throw this.alreadyRegistered();
  }

  /** The one price of a paid event; an older event with several needs a choice. */
  private async onlyTicketOf(eventId: string): Promise<string> {
    const tickets = await this.ticketModel.findAll({
      where: { eventId, status: TicketTypeStatus.Active },
      attributes: ['id'],
      limit: 2,
    });
    if (tickets.length !== 1)
      throw eventRuleViolation(
        'Choose a ticket type for this paid event',
        ErrorCode.TicketTypeRequired,
      );
    return tickets[0].id;
  }

  /** Why a ticket type could not supply the seats. */
  private async ticketRefusal(
    eventId: string,
    ticketTypeId: string,
    transaction: Transaction,
  ): Promise<AppException> {
    const ticket = await this.ticketModel.findOne({
      where: { id: ticketTypeId, eventId },
      transaction,
    });
    if (
      !ticket ||
      ticket.status !== TicketTypeStatus.Active ||
      !isTicketOnSale(ticket, new Date())
    ) {
      return eventRuleViolation(
        'This ticket type is not on sale',
        ErrorCode.TicketTypeUnavailable,
      );
    }
    return new ResourceConflictException(
      'This ticket type is sold out',
      ErrorCode.TicketSoldOut,
    );
  }

  /**
   * The only unique index a new registration can hit is the partial
   * (event_id, email) index on active registrations: a concurrent duplicate.
   */
  private translateDuplicate(error: unknown): unknown {
    return error instanceof UniqueConstraintError
      ? this.alreadyRegistered()
      : error;
  }

  private alreadyRegistered(): ResourceConflictException {
    return new ResourceConflictException(
      'This email is already registered for the event',
      ErrorCode.AlreadyRegistered,
    );
  }

  private async lock(
    eventId: string,
    id: string,
    transaction: Transaction,
  ): Promise<EventRegistration> {
    const registration = await this.registrationModel.findOne({
      where: { id, eventId },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!registration)
      throw new ResourceNotFoundException('Registration not found');
    return registration;
  }

  private async assertEventExists(eventId: string): Promise<void> {
    if ((await this.eventModel.count({ where: { id: eventId } })) === 0) {
      throw new ResourceNotFoundException('Event not found');
    }
  }
}
