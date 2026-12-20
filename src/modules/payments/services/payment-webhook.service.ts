import { createHash, randomUUID } from 'node:crypto';

import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { InjectConnection } from '@nestjs/sequelize';
import { QueryTypes, type Transaction } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';

import { ErrorCode } from '../../../common/constants/error-codes';
import { AppException } from '../../../common/exceptions/app.exception';
import { TransactionManager } from '../../../database/transaction.manager';
import type {
  GatewayPayment,
  PaymentGateway,
} from '../gateway/payment-gateway.interface';
import { WebhookEventStatus } from '../models/payment-webhook-event.model';
import {
  PAYMENT_GATEWAY,
  PaymentWebhookEventType,
} from '../payments.constants';

/**
 * A domain that owns gateway orders (donations, event registrations). Each
 * registers itself with PaymentWebhookService at start-up.
 */
export interface PaymentOrderHandler {
  /** Short label used in webhook outcomes, e.g. "donation". */
  readonly kind: string;
  /**
   * Applies a payment from a verified webhook to the order it belongs to,
   * inside `transaction` (which also records the webhook delivery). Returns a
   * short outcome, or null when the order is not this handler's.
   */
  handleWebhookPayment(
    event: PaymentWebhookEventType,
    payment: GatewayPayment,
    transaction: Transaction,
  ): Promise<string | null>;
}

export interface WebhookResult {
  status: 'processed' | 'ignored' | 'duplicate';
  outcome?: string;
}

const SUPPORTED_EVENTS = new Set<string>(
  Object.values(PaymentWebhookEventType),
);
const EVENT_ID_PATTERN = /^[A-Za-z0-9_.:-]{1,200}$/;

/**
 * Receives gateway webhooks: verifies the signature over the raw body,
 * de-duplicates deliveries and hands the payment to the domain that owns the
 * order. The de-duplication row is written in the same transaction as the
 * domain changes, so an event is applied exactly once: a failure rolls both
 * back and the gateway's retry is processed normally, while a redelivery of
 * an applied event is recognised and skipped.
 */
@Injectable()
export class PaymentWebhookService {
  private readonly logger = new Logger(PaymentWebhookService.name);
  private readonly handlers: PaymentOrderHandler[] = [];

  constructor(
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
    @InjectConnection() private readonly sequelize: Sequelize,
    private readonly transactions: TransactionManager,
  ) {}

  register(handler: PaymentOrderHandler): void {
    this.handlers.push(handler);
  }

  async handle(
    rawBody: Buffer | undefined,
    signature: string | undefined,
    eventIdHeader: string | undefined,
  ): Promise<WebhookResult> {
    if (!this.gateway.webhooksConfigured()) {
      this.logger.warn(
        'Received a payment webhook but no webhook secret is configured',
      );
      throw new AppException(
        HttpStatus.SERVICE_UNAVAILABLE,
        ErrorCode.PaymentsNotConfigured,
        'Payment webhooks are not configured',
      );
    }
    if (
      !rawBody ||
      !signature ||
      !this.gateway.verifyWebhookSignature(rawBody, signature)
    ) {
      this.logger.warn(
        'Rejected a payment webhook with a missing or invalid signature',
      );
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.WebhookSignatureInvalid,
        'Invalid webhook signature',
      );
    }

    let payload: unknown;
    try {
      payload = JSON.parse(rawBody.toString('utf8'));
    } catch {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.BadRequest,
        'The webhook body is not valid JSON',
      );
    }
    const eventType = this.eventType(payload);
    const eventId =
      eventIdHeader && EVENT_ID_PATTERN.test(eventIdHeader)
        ? eventIdHeader
        : `sha256:${createHash('sha256').update(rawBody).digest('hex')}`;

    const result = await this.transactions.run(
      async (transaction): Promise<WebhookResult> => {
        if (!(await this.recordDelivery(eventId, eventType, transaction))) {
          return { status: 'duplicate' };
        }
        const { status, outcome } = await this.dispatch(
          eventType,
          payload,
          transaction,
        );
        await this.sequelize.query(
          'UPDATE payment_webhook_events SET status = :status, outcome = :outcome WHERE gateway = :gateway AND event_id = :eventId',
          {
            replacements: {
              status,
              outcome,
              gateway: this.gateway.name,
              eventId,
            },
            transaction,
          },
        );
        return {
          status:
            status === WebhookEventStatus.Processed ? 'processed' : 'ignored',
          outcome,
        };
      },
    );
    this.logger.log(
      { eventType, status: result.status, outcome: result.outcome },
      'Payment webhook handled',
    );
    return result;
  }

  /** Inserts the delivery record; false when this event was already recorded (a redelivery). */
  private async recordDelivery(
    eventId: string,
    eventType: string,
    transaction: Transaction,
  ): Promise<boolean> {
    const rows = await this.sequelize.query<{ id: string }>(
      `INSERT INTO payment_webhook_events (id, gateway, event_id, event_type, status, created_at)
       VALUES (:id, :gateway, :eventId, :eventType, :status, now())
       ON CONFLICT (gateway, event_id) DO NOTHING
       RETURNING id`,
      {
        replacements: {
          id: randomUUID(),
          gateway: this.gateway.name,
          eventId,
          eventType: eventType.slice(0, 100),
          status: WebhookEventStatus.Ignored,
        },
        type: QueryTypes.SELECT,
        transaction,
      },
    );
    return rows.length === 1;
  }

  private async dispatch(
    eventType: string,
    payload: unknown,
    transaction: Transaction,
  ): Promise<{ status: WebhookEventStatus; outcome: string }> {
    if (!SUPPORTED_EVENTS.has(eventType)) {
      return {
        status: WebhookEventStatus.Ignored,
        outcome: 'unsupported_event',
      };
    }
    const payment = this.gateway.parseWebhookPayment(payload);
    if (!payment?.orderId) {
      return { status: WebhookEventStatus.Ignored, outcome: 'no_order' };
    }
    for (const handler of this.handlers) {
      const outcome = await handler.handleWebhookPayment(
        eventType as PaymentWebhookEventType,
        payment,
        transaction,
      );
      if (outcome !== null) {
        return {
          status: WebhookEventStatus.Processed,
          outcome: `${handler.kind}:${outcome}`.slice(0, 100),
        };
      }
    }
    return { status: WebhookEventStatus.Ignored, outcome: 'unknown_order' };
  }

  private eventType(payload: unknown): string {
    const event =
      typeof payload === 'object' && payload !== null
        ? (payload as { event?: unknown }).event
        : undefined;
    return typeof event === 'string' && event.length > 0 ? event : 'unknown';
  }
}
