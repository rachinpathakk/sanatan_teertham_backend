import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/sequelize';
import { QueryTypes, type Transaction } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';

import { AuditService } from '../../audit/services/audit.service';
import {
  EventStatus,
  HOLD_EXPIRED_REASON,
  RegistrationStatus,
} from '../events.enums';

/** Statuses whose registrations hold seats (counted in the reserved counters). */
const SEAT_HOLDING: readonly RegistrationStatus[] = [
  RegistrationStatus.Pending,
  RegistrationStatus.Confirmed,
];

interface ReleasedRow {
  id: string;
  event_id: string;
  ticket_type_id: string | null;
  number_of_participants: number;
  previous_status: RegistrationStatus;
}

/**
 * Seat accounting for events, safe under concurrency.
 *
 * Seats are taken with ONE conditional UPDATE per counter
 * (`... SET reserved = reserved + n WHERE reserved + n <= capacity`): the row
 * lock that UPDATE takes serialises concurrent registrations, the WHERE
 * re-checks capacity after waiting, and CHECK constraints are the final
 * guard. No read-then-write race is possible, on one instance or many.
 * Every method runs inside the caller's transaction, so a later failure (for
 * example a duplicate email) gives the seats back automatically.
 */
@Injectable()
export class EventCapacityService {
  constructor(
    @InjectConnection() private readonly sequelize: Sequelize,
    private readonly audit: AuditService,
  ) {}

  /**
   * Takes `count` seats of the event when its status is one of `statuses`
   * and capacity allows. False when it does not (full or wrong status).
   */
  async reserveEventSeats(
    eventId: string,
    count: number,
    statuses: readonly EventStatus[],
    transaction: Transaction,
  ): Promise<boolean> {
    const rows = await this.sequelize.query<{ id: string }>(
      `UPDATE events
          SET reserved_participants = reserved_participants + :count, updated_at = now()
        WHERE id = :eventId
          AND status IN (:statuses)
          AND (max_participants IS NULL OR reserved_participants + :count <= max_participants)
        RETURNING id`,
      {
        replacements: { eventId, count, statuses: [...statuses] },
        type: QueryTypes.SELECT,
        transaction,
      },
    );
    return rows.length === 1;
  }

  /**
   * Takes `count` seats of a ticket type. With `checkSale`, the ticket must
   * also be ACTIVE and inside its sale window. Returns the price and currency
   * when the seats were taken, null otherwise.
   */
  async reserveTicketSeats(
    eventId: string,
    ticketTypeId: string,
    count: number,
    checkSale: boolean,
    transaction: Transaction,
  ): Promise<{ price: string; currency: string } | null> {
    const saleCondition = checkSale
      ? `AND status = 'ACTIVE'
         AND (sale_start_date IS NULL OR sale_start_date <= now())
         AND (sale_end_date IS NULL OR sale_end_date >= now())`
      : '';
    const rows = await this.sequelize.query<{
      price: string;
      currency: string;
    }>(
      `UPDATE event_ticket_types
          SET reserved_count = reserved_count + :count, updated_at = now()
        WHERE id = :ticketTypeId
          AND event_id = :eventId
          ${saleCondition}
          AND (capacity IS NULL OR reserved_count + :count <= capacity)
        RETURNING price, currency`,
      {
        replacements: { eventId, ticketTypeId, count },
        type: QueryTypes.SELECT,
        transaction,
      },
    );
    return rows[0] ?? null;
  }

  /** Gives back seats held by a registration that stops holding them. */
  async releaseSeats(
    eventId: string,
    ticketTypeId: string | null,
    count: number,
    transaction: Transaction,
  ): Promise<void> {
    await this.sequelize.query(
      `UPDATE events SET reserved_participants = reserved_participants - :count, updated_at = now() WHERE id = :eventId`,
      { replacements: { eventId, count }, transaction },
    );
    if (ticketTypeId) {
      await this.sequelize.query(
        `UPDATE event_ticket_types SET reserved_count = reserved_count - :count, updated_at = now() WHERE id = :ticketTypeId`,
        { replacements: { ticketTypeId, count }, transaction },
      );
    }
  }

  /**
   * Cancels PENDING paid registrations whose payment hold has lapsed (of one
   * event, or of all events) and gives their seats back. Returns how many.
   */
  async releaseExpiredHolds(
    eventId: string | null,
    transaction: Transaction,
  ): Promise<number> {
    const rows = await this.sequelize.query<ReleasedRow>(
      `UPDATE event_registrations
          SET registration_status = 'CANCELLED', cancelled_at = now(), cancellation_reason = :reason, updated_at = now()
        WHERE registration_status = 'PENDING'
          AND hold_expires_at IS NOT NULL
          AND hold_expires_at < now()
          ${eventId ? 'AND event_id = :eventId' : ''}
        RETURNING id, event_id, ticket_type_id, number_of_participants, 'PENDING' AS previous_status`,
      {
        replacements: { reason: HOLD_EXPIRED_REASON, eventId },
        type: QueryTypes.SELECT,
        transaction,
      },
    );
    await this.releaseRows(rows, transaction);
    for (const row of rows) {
      await this.audit.record(
        {
          action: 'event_registration.hold_expired',
          entityType: 'EventRegistration',
          entityId: row.id,
          changes: {
            registrationStatus: {
              from: RegistrationStatus.Pending,
              to: RegistrationStatus.Cancelled,
            },
          },
          actor: null,
        },
        transaction,
      );
    }
    return rows.length;
  }

  /** Cancels the event's registrations in `statuses` (event cancelled or completed); returns how many. */
  async cancelActiveRegistrations(
    eventId: string,
    statuses: readonly RegistrationStatus[],
    reason: string,
    transaction: Transaction,
  ): Promise<number> {
    const rows = await this.sequelize.query<ReleasedRow>(
      `WITH target AS (
         SELECT id, registration_status FROM event_registrations
          WHERE event_id = :eventId AND registration_status IN (:statuses)
          FOR UPDATE
       )
       UPDATE event_registrations r
          SET registration_status = 'CANCELLED', cancelled_at = now(), cancellation_reason = :reason, updated_at = now()
         FROM target
        WHERE r.id = target.id
        RETURNING r.id, r.event_id, r.ticket_type_id, r.number_of_participants, target.registration_status AS previous_status`,
      {
        replacements: { eventId, statuses: [...statuses], reason },
        type: QueryTypes.SELECT,
        transaction,
      },
    );
    await this.releaseRows(rows, transaction);
    return rows.length;
  }

  private async releaseRows(
    rows: ReleasedRow[],
    transaction: Transaction,
  ): Promise<void> {
    const perEvent = new Map<string, number>();
    const perTicket = new Map<string, number>();
    for (const row of rows) {
      if (!SEAT_HOLDING.includes(row.previous_status)) continue;
      const count = row.number_of_participants;
      perEvent.set(row.event_id, (perEvent.get(row.event_id) ?? 0) + count);
      if (row.ticket_type_id)
        perTicket.set(
          row.ticket_type_id,
          (perTicket.get(row.ticket_type_id) ?? 0) + count,
        );
    }
    for (const [eventId, count] of perEvent) {
      await this.sequelize.query(
        `UPDATE events SET reserved_participants = reserved_participants - :count, updated_at = now() WHERE id = :eventId`,
        { replacements: { eventId, count }, transaction },
      );
    }
    for (const [ticketTypeId, count] of perTicket) {
      await this.sequelize.query(
        `UPDATE event_ticket_types SET reserved_count = reserved_count - :count, updated_at = now() WHERE id = :ticketTypeId`,
        { replacements: { ticketTypeId, count }, transaction },
      );
    }
  }
}
