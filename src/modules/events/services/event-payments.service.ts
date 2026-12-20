import {
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  type OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import {
  literal,
  Op,
  QueryTypes,
  where as sqlWhere,
  type Transaction,
  type WhereOptions,
} from 'sequelize';

import { ErrorCode } from '../../../common/constants/error-codes';
import {
  AppException,
  ResourceNotFoundException,
} from '../../../common/exceptions/app.exception';
import { normalizeMoney, toMinorUnits } from '../../../common/utils/money.util';
import { PaginatedResult } from '../../../common/utils/pagination.util';
import {
  andWhere,
  escapeLike,
  rangeWhere,
} from '../../../common/utils/query.util';
import { TransactionManager } from '../../../database/transaction.manager';
import { AuditService } from '../../audit/services/audit.service';
import type {
  CheckoutDetails,
  GatewayPayment,
  PaymentGateway,
} from '../../payments/gateway/payment-gateway.interface';
import {
  failureReason,
  paymentMismatch,
  safeGatewayMetadata,
  truncate,
  type PaymentOutcome,
  type PaymentSource,
} from '../../payments/payment.util';
import {
  PAYMENT_GATEWAY,
  PaymentGatewayName,
  PaymentTransactionStatus,
  type PaymentWebhookEventType,
} from '../../payments/payments.constants';
import {
  PaymentWebhookService,
  type PaymentOrderHandler,
} from '../../payments/services/payment-webhook.service';
import type {
  ListEventPaymentsQueryDto,
  VerifyRegistrationPaymentDto,
} from '../dto/event.dto';
import type { EventPaymentsSummaryDto } from '../dto/event-response.dto';
import {
  ACTIVE_REGISTRATION_STATUSES,
  EventStatus,
  HOLD_EXPIRED_REASON,
  RegistrationPaymentStatus,
  RegistrationStatus,
  PaymentOutcome as PaymentOutcomeLabel,
} from '../events.enums';
import { paymentOutcomeSql } from '../events.rules';
import { Event } from '../models/event.model';
import {
  organisationConfig,
  type OrganisationConfig,
} from '../../../config/organisation.config';
import { EventPaymentTransaction } from '../models/event-payment-transaction.model';
import { EventRegistration } from '../models/event-registration.model';
import { EventCapacityService } from './event-capacity.service';

const ENTITY = 'EventRegistration';

const REGISTRATION_ATTRIBUTES = [
  'id',
  'registrationNumber',
  'eventId',
  'registrationStatus',
  'holdExpiresAt',
];
const EVENT_TITLE = { model: Event, as: 'event', attributes: ['id', 'title'] };

/** Event statuses in which a late payment may still take back its released seats. */
const LATE_PAYMENT_EVENT_STATUSES = [
  EventStatus.Published,
  EventStatus.RegistrationOpen,
  EventStatus.RegistrationClosed,
];

/**
 * Payments for paid event registrations, through the same gateway as
 * donations but recorded separately (event_payment_transactions) and never
 * counted as donations.
 *
 * As with donations, a registration is CONFIRMED only from the gateway's own
 * record of a captured payment for the exact amount: after a checkout
 * signature check plus a server-side fetch, or from a signed webhook. Both
 * paths lock the registration and are idempotent per gateway payment id.
 */
@Injectable()
export class EventPaymentsService implements OnModuleInit, PaymentOrderHandler {
  readonly kind = 'event_registration';
  private readonly logger = new Logger(EventPaymentsService.name);

  constructor(
    @InjectModel(EventRegistration)
    private readonly registrationModel: typeof EventRegistration,
    @InjectModel(EventPaymentTransaction)
    private readonly paymentModel: typeof EventPaymentTransaction,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
    private readonly webhooks: PaymentWebhookService,
    private readonly capacity: EventCapacityService,
    private readonly transactions: TransactionManager,
    private readonly audit: AuditService,
    @Inject(organisationConfig.KEY)
    private readonly organisation: OrganisationConfig,
  ) {}

  onModuleInit(): void {
    this.webhooks.register(this);
  }

  assertGatewayReady(): void {
    if (!this.gateway.isConfigured()) {
      throw new AppException(
        HttpStatus.SERVICE_UNAVAILABLE,
        ErrorCode.PaymentsNotConfigured,
        'Paid registrations are not available at the moment',
      );
    }
  }

  /** Creates the gateway order of a new PENDING paid registration (no database transaction around the HTTP call). */
  async createOrder(registration: EventRegistration): Promise<CheckoutDetails> {
    const amount = registration.amountDue;
    const currency = registration.currency;
    if (!amount || !currency) throw new Error('Not a paid registration');
    const order = await this.gateway.createOrder({
      amountMinor: toMinorUnits(amount),
      currency,
      receipt: registration.registrationNumber,
      notes: {
        kind: this.kind,
        registrationNumber: registration.registrationNumber,
      },
    });
    await this.paymentModel.create({
      eventRegistrationId: registration.id,
      gateway: PaymentGatewayName.Razorpay,
      gatewayOrderId: order.id,
      amount,
      currency,
      status: PaymentTransactionStatus.Created,
    });
    return this.checkout(order.id, order.amountMinor, currency);
  }

  /**
   * Checkout details of a PENDING paid registration's existing order, e.g.
   * when the payer closed the checkout and wants to try again before the
   * hold expires.
   */
  async existingCheckout(
    registration: EventRegistration,
  ): Promise<CheckoutDetails> {
    this.assertGatewayReady();
    if (
      registration.registrationStatus !== RegistrationStatus.Pending ||
      registration.paymentStatus === RegistrationPaymentStatus.Paid ||
      !registration.amountDue ||
      !registration.currency
    ) {
      throw new AppException(
        HttpStatus.CONFLICT,
        ErrorCode.InvalidStateTransition,
        'This registration is not awaiting payment',
      );
    }
    const order = await this.paymentModel.findOne({
      where: {
        eventRegistrationId: registration.id,
        gateway: PaymentGatewayName.Razorpay,
      },
      order: [['createdAt', 'ASC']],
    });
    if (!order)
      throw new ResourceNotFoundException(
        'No payment order exists for this registration',
      );
    return this.checkout(
      order.gatewayOrderId,
      toMinorUnits(registration.amountDue),
      registration.currency,
    );
  }

  /** Verifies a checkout result server-side (signature + gateway fetch) and applies it. */
  async verifyCheckout(
    registrationId: string,
    dto: VerifyRegistrationPaymentDto,
  ): Promise<EventRegistration> {
    this.assertGatewayReady();
    if (
      (await this.registrationModel.count({
        where: { id: registrationId },
      })) === 0
    ) {
      throw new ResourceNotFoundException('Registration not found');
    }
    const order = await this.paymentModel.findOne({
      where: {
        eventRegistrationId: registrationId,
        gatewayOrderId: dto.gatewayOrderId,
      },
      attributes: ['id'],
    });
    if (!order)
      throw this.verificationFailed(
        'The payment does not belong to this registration',
      );
    if (
      !this.gateway.verifyCheckoutSignature(
        dto.gatewayOrderId,
        dto.gatewayPaymentId,
        dto.signature,
      )
    ) {
      this.logger.warn(
        { registrationId },
        'Rejected an event checkout with an invalid signature',
      );
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.PaymentSignatureInvalid,
        'The payment signature is not valid',
      );
    }
    const payment = await this.gateway.fetchPayment(dto.gatewayPaymentId);
    if (payment.orderId !== dto.gatewayOrderId) {
      this.logger.warn(
        { registrationId },
        'Rejected an event checkout whose payment belongs to another order',
      );
      throw this.verificationFailed(
        'The payment does not belong to this registration',
      );
    }
    const outcome = await this.transactions.run((transaction) =>
      this.applyPayment(
        registrationId,
        dto.gatewayOrderId,
        payment,
        'checkout',
        transaction,
      ),
    );
    if (outcome === 'requires_review') {
      throw this.verificationFailed(
        'The payment could not be matched to the registration; it has been flagged for review',
      );
    }
    const registration = await this.registrationModel.findByPk(registrationId);
    if (!registration)
      throw new ResourceNotFoundException('Registration not found');
    return registration;
  }

  /** PaymentOrderHandler: a verified webhook for one of our orders. */
  async handleWebhookPayment(
    _event: PaymentWebhookEventType,
    payment: GatewayPayment,
    transaction: Transaction,
  ): Promise<string | null> {
    if (!payment.orderId) return null;
    const order = await this.paymentModel.findOne({
      where: {
        gateway: PaymentGatewayName.Razorpay,
        gatewayOrderId: payment.orderId,
      },
      attributes: ['eventRegistrationId'],
      transaction,
    });
    if (!order) return null;
    return this.applyPayment(
      order.eventRegistrationId,
      payment.orderId,
      payment,
      'webhook',
      transaction,
    );
  }

  /** Applies the gateway's record of a payment to a registration, inside `transaction`. */
  async applyPayment(
    registrationId: string,
    orderId: string,
    payment: GatewayPayment,
    source: PaymentSource,
    transaction: Transaction,
  ): Promise<PaymentOutcome> {
    if (payment.orderId !== orderId)
      throw this.verificationFailed(
        'The payment does not belong to this registration',
      );
    const registration = await this.registrationModel.findByPk(registrationId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!registration?.amountDue || !registration.currency)
      throw new ResourceNotFoundException('Registration not found');
    const attempts = await this.paymentModel.findAll({
      where: { eventRegistrationId: registrationId },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const own = attempts.find(
      (attempt) => attempt.gatewayPaymentId === payment.id,
    );
    if (own?.status === PaymentTransactionStatus.Success)
      return 'already_confirmed';
    if (own?.status === PaymentTransactionStatus.RequiresReview)
      return 'requires_review';

    const unusedOrderRow = attempts.find(
      (attempt) =>
        attempt.gatewayOrderId === orderId && !attempt.gatewayPaymentId,
    );
    const attempt =
      own ??
      unusedOrderRow ??
      this.paymentModel.build({
        eventRegistrationId: registrationId,
        gateway: PaymentGatewayName.Razorpay,
        gatewayOrderId: orderId,
        amount: registration.amountDue,
        currency: registration.currency,
        status: PaymentTransactionStatus.Created,
      });
    attempt.gatewayPaymentId = payment.id;
    attempt.gatewayMetadata = safeGatewayMetadata(payment);
    const mismatch = paymentMismatch(
      { amount: registration.amountDue, currency: registration.currency },
      payment,
    );

    switch (payment.status) {
      case 'captured': {
        if (mismatch)
          return this.flagForReview(
            registration,
            attempt,
            mismatch,
            source,
            transaction,
          );
        if (registration.paymentStatus === RegistrationPaymentStatus.Paid) {
          return this.flagForReview(
            registration,
            attempt,
            'DUPLICATE_PAYMENT: the registration was already paid by another payment',
            source,
            transaction,
          );
        }
        if (registration.registrationStatus === RegistrationStatus.Cancelled) {
          const reason = await this.retakeSeatsAfterLatePayment(
            registration,
            transaction,
          );
          if (reason)
            return this.flagForReview(
              registration,
              attempt,
              reason,
              source,
              transaction,
            );
        } else if (
          registration.registrationStatus !== RegistrationStatus.Pending
        ) {
          return this.flagForReview(
            registration,
            attempt,
            `UNEXPECTED_STATE: payment for a ${registration.registrationStatus} registration`,
            source,
            transaction,
          );
        }
        const now = new Date();
        attempt.status = PaymentTransactionStatus.Success;
        attempt.verifiedAt = now;
        attempt.failureReason = null;
        await attempt.save({ transaction });
        const from = registration.registrationStatus;
        registration.set({
          registrationStatus: RegistrationStatus.Confirmed,
          paymentStatus: RegistrationPaymentStatus.Paid,
          confirmedAt: now,
          cancelledAt: null,
          cancellationReason: null,
        });
        await registration.save({ transaction });
        await this.audit.record(
          {
            action: 'event_registration.payment_confirmed',
            entityType: ENTITY,
            entityId: registration.id,
            changes: {
              registrationStatus: { from, to: RegistrationStatus.Confirmed },
            },
            metadata: { source, gatewayPaymentId: payment.id },
            actor: null,
          },
          transaction,
        );
        return 'confirmed';
      }
      case 'authorized': {
        if (mismatch)
          return this.flagForReview(
            registration,
            attempt,
            mismatch,
            source,
            transaction,
          );
        if (attempt.status === PaymentTransactionStatus.Created)
          attempt.status = PaymentTransactionStatus.Authorized;
        await attempt.save({ transaction });
        return 'authorized';
      }
      case 'failed': {
        attempt.status = PaymentTransactionStatus.Failed;
        attempt.failureReason = failureReason(payment);
        await attempt.save({ transaction });
        // The registration stays PENDING until its hold expires, so the payer can retry the same order.
        if (
          registration.registrationStatus === RegistrationStatus.Pending &&
          registration.paymentStatus === RegistrationPaymentStatus.Pending
        ) {
          registration.paymentStatus = RegistrationPaymentStatus.Failed;
          await registration.save({ transaction });
        }
        return 'failed';
      }
      case 'refunded':
        return this.flagForReview(
          registration,
          attempt,
          'REFUNDED_AT_GATEWAY: refunds are not recorded by this system',
          source,
          transaction,
        );
      default:
        return 'ignored';
    }
  }

  /** Payments of one event, or of all, by outcome. Amounts are summed in SQL NUMERIC. */
  async summary(eventId?: string): Promise<EventPaymentsSummaryDto> {
    const rows = await this.paymentModel.sequelize!.query<{
      outcome: PaymentOutcomeLabel;
      count: string;
      total: string;
    }>(
      `SELECT outcome, COUNT(*) AS count, SUM(amount)::text AS total
         FROM (SELECT p.amount, ${paymentOutcomeSql('p', 'r')} AS outcome
                 FROM event_payment_transactions p
                 JOIN event_registrations r ON r.id = p.event_registration_id
                ${eventId ? 'WHERE r.event_id = :eventId' : ''}) payments
        GROUP BY outcome`,
      { replacements: { eventId }, type: QueryTypes.SELECT },
    );
    const of = (
      outcome: PaymentOutcomeLabel,
    ): { count: number; total: string } => {
      const row = rows.find((item) => item.outcome === outcome);
      return {
        count: Number(row?.count ?? 0),
        total: normalizeMoney(row?.total ?? '0'),
      };
    };
    return {
      currency: this.organisation.currency,
      successful: of(PaymentOutcomeLabel.Successful),
      pending: of(PaymentOutcomeLabel.Pending),
      failed: of(PaymentOutcomeLabel.Failed),
      needsReview: of(PaymentOutcomeLabel.NeedsReview),
    };
  }

  // --- staff -----------------------------------------------------------------------------

  async list(
    query: ListEventPaymentsQueryDto,
  ): Promise<PaginatedResult<EventPaymentTransaction>> {
    const where: WhereOptions<EventPaymentTransaction> = {};
    const created = rangeWhere(
      query.from ? new Date(query.from) : undefined,
      query.to ? new Date(query.to) : undefined,
    );
    if (created) where.createdAt = created;
    const conditions: Array<WhereOptions<EventPaymentTransaction> | undefined> =
      [where];
    if (query.eventId)
      conditions.push({ '$registration.event_id$': query.eventId });
    if (query.outcome)
      conditions.push({
        [Op.and]: [
          sqlWhere(
            literal(
              paymentOutcomeSql('"EventPaymentTransaction"', '"registration"'),
            ),
            query.outcome,
          ),
        ],
      } as WhereOptions<EventPaymentTransaction>);
    const term = query.search?.trim();
    if (term) {
      const pattern = `%${escapeLike(term)}%`;
      conditions.push({
        [Op.or]: [
          { gatewayOrderId: { [Op.iLike]: pattern } },
          { gatewayPaymentId: { [Op.iLike]: pattern } },
          { '$registration.registration_number$': { [Op.iLike]: pattern } },
        ],
      });
    }
    const { rows, count } = await this.paymentModel.findAndCountAll({
      where: andWhere<EventPaymentTransaction>(...conditions),
      include: [
        {
          model: EventRegistration,
          as: 'registration',
          attributes: REGISTRATION_ATTRIBUTES,
          include: [EVENT_TITLE],
        },
      ],
      offset: query.offset,
      limit: query.limit,
      order: [
        ['createdAt', query.sortOrder],
        ['id', 'ASC'],
      ],
      distinct: true,
    });
    return PaginatedResult.of(rows, count, query.page, query.limit);
  }

  async get(id: string): Promise<EventPaymentTransaction> {
    const row = await this.paymentModel.findByPk(id, {
      include: [
        {
          model: EventRegistration,
          as: 'registration',
          attributes: REGISTRATION_ATTRIBUTES,
          include: [EVENT_TITLE],
        },
      ],
    });
    if (!row) throw new ResourceNotFoundException('Event payment not found');
    return row;
  }

  // --- helpers ----------------------------------------------------------------------------

  /**
   * A payment captured after its hold lapsed: take the seats again if they
   * are still free, so the payer gets what they paid for. Returns a review
   * reason when that is not possible (staff then refund outside the system).
   */
  private async retakeSeatsAfterLatePayment(
    registration: EventRegistration,
    transaction: Transaction,
  ): Promise<string | null> {
    if (registration.cancellationReason !== HOLD_EXPIRED_REASON) {
      return 'PAID_AFTER_CANCELLATION: the registration was cancelled';
    }
    const duplicate = await this.registrationModel.count({
      where: {
        eventId: registration.eventId,
        email: registration.email,
        registrationStatus: { [Op.in]: [...ACTIVE_REGISTRATION_STATUSES] },
        id: { [Op.ne]: registration.id },
      },
      transaction,
    });
    if (duplicate > 0)
      return 'PAID_AFTER_HOLD_EXPIRED: the email has registered again';
    const count = registration.numberOfParticipants;
    if (
      !(await this.capacity.reserveEventSeats(
        registration.eventId,
        count,
        LATE_PAYMENT_EVENT_STATUSES,
        transaction,
      ))
    ) {
      return 'PAID_AFTER_HOLD_EXPIRED: no seats left';
    }
    if (
      registration.ticketTypeId &&
      !(await this.capacity.reserveTicketSeats(
        registration.eventId,
        registration.ticketTypeId,
        count,
        false,
        transaction,
      ))
    ) {
      // Gives the event seats back too: the caller rolls back only on errors, so undo explicitly.
      await this.capacity.releaseSeats(
        registration.eventId,
        null,
        count,
        transaction,
      );
      return 'PAID_AFTER_HOLD_EXPIRED: the ticket type is sold out';
    }
    return null;
  }

  private async flagForReview(
    registration: EventRegistration,
    attempt: EventPaymentTransaction,
    reason: string,
    source: PaymentSource,
    transaction: Transaction,
  ): Promise<PaymentOutcome> {
    attempt.status = PaymentTransactionStatus.RequiresReview;
    attempt.failureReason = truncate(reason, 500);
    await attempt.save({ transaction });
    await this.audit.record(
      {
        action: 'event_registration.payment_review_required',
        entityType: ENTITY,
        entityId: registration.id,
        metadata: {
          source,
          gatewayPaymentId: attempt.gatewayPaymentId,
          reason,
        },
        actor: null,
      },
      transaction,
    );
    this.logger.warn(
      { registrationId: registration.id, reason: reason.split(':')[0] },
      'Event payment needs review',
    );
    return 'requires_review';
  }

  private checkout(
    orderId: string,
    amountMinor: number,
    currency: string,
  ): CheckoutDetails {
    return {
      gateway: this.gateway.name,
      keyId: this.gateway.publicKeyId(),
      orderId,
      amountMinor,
      currency,
    };
  }

  private verificationFailed(message: string): AppException {
    return new AppException(
      HttpStatus.UNPROCESSABLE_ENTITY,
      ErrorCode.PaymentVerificationFailed,
      message,
    );
  }
}
