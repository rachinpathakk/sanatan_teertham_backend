import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';

import { ErrorCode } from '../../../common/constants/error-codes';
import { AppException } from '../../../common/exceptions/app.exception';
import {
  paymentsConfig,
  type PaymentsConfig,
} from '../../../config/payments.config';
import { PaymentGatewayName } from '../payments.constants';
import type {
  CreateOrderInput,
  GatewayOrder,
  GatewayPayment,
  GatewayPaymentStatus,
  PaymentGateway,
} from './payment-gateway.interface';
import { hmacSha256Hex, safeEqualHex } from './signature.util';

const PAYMENT_STATUSES: readonly GatewayPaymentStatus[] = [
  'created',
  'authorized',
  'captured',
  'refunded',
  'failed',
];

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/** Maps a Razorpay payment entity; null when it is not one. Contact details in it are ignored. */
export function toGatewayPayment(entity: unknown): GatewayPayment | null {
  const payment = asRecord(entity);
  if (!payment) return null;
  const { id, amount, currency, status } = payment;
  if (
    typeof id !== 'string' ||
    typeof amount !== 'number' ||
    !Number.isSafeInteger(amount) ||
    typeof currency !== 'string' ||
    !PAYMENT_STATUSES.includes(status as GatewayPaymentStatus)
  ) {
    return null;
  }
  return {
    id,
    orderId: stringOrNull(payment.order_id),
    amountMinor: amount,
    currency: currency.toUpperCase(),
    status: status as GatewayPaymentStatus,
    method: stringOrNull(payment.method),
    errorCode: stringOrNull(payment.error_code),
    errorDescription: stringOrNull(payment.error_description),
  };
}

/**
 * Razorpay (https://razorpay.com/docs/api/) over its REST API.
 *
 * Security notes:
 *   - the key secret and webhook secret are only used for HMACs and the Basic
 *     auth header; neither is ever logged or returned;
 *   - signatures are compared in constant time;
 *   - payment status and amount always come from Razorpay itself (API fetch or
 *     signed webhook), never from the browser.
 */
@Injectable()
export class RazorpayGateway implements PaymentGateway {
  readonly name = PaymentGatewayName.Razorpay;
  private readonly logger = new Logger(RazorpayGateway.name);

  constructor(
    @Inject(paymentsConfig.KEY) private readonly config: PaymentsConfig,
  ) {}

  isConfigured(): boolean {
    return Boolean(
      this.config.razorpay.keyId && this.config.razorpay.keySecret,
    );
  }

  webhooksConfigured(): boolean {
    return Boolean(this.config.razorpay.webhookSecret);
  }

  publicKeyId(): string {
    return this.config.razorpay.keyId;
  }

  async createOrder(input: CreateOrderInput): Promise<GatewayOrder> {
    const body = await this.request('POST', '/orders', {
      amount: input.amountMinor,
      currency: input.currency,
      receipt: input.receipt.slice(0, 40),
      notes: input.notes,
    });
    const id = stringOrNull(body.id);
    if (!id || body.amount !== input.amountMinor) {
      throw this.gatewayError(
        'Unexpected order response from the payment gateway',
      );
    }
    return {
      id,
      amountMinor: input.amountMinor,
      currency:
        typeof body.currency === 'string' ? body.currency : input.currency,
      receipt: stringOrNull(body.receipt),
    };
  }

  async fetchPayment(paymentId: string): Promise<GatewayPayment> {
    const payment = toGatewayPayment(
      await this.request('GET', `/payments/${encodeURIComponent(paymentId)}`),
    );
    if (!payment || payment.id !== paymentId) {
      throw this.gatewayError(
        'Unexpected payment response from the payment gateway',
      );
    }
    return payment;
  }

  verifyCheckoutSignature(
    orderId: string,
    paymentId: string,
    signature: string,
  ): boolean {
    if (!this.isConfigured()) return false;
    return safeEqualHex(
      hmacSha256Hex(this.config.razorpay.keySecret, `${orderId}|${paymentId}`),
      signature,
    );
  }

  verifyWebhookSignature(rawBody: Buffer, signature: string): boolean {
    if (!this.webhooksConfigured()) return false;
    return safeEqualHex(
      hmacSha256Hex(this.config.razorpay.webhookSecret, rawBody),
      signature,
    );
  }

  parseWebhookPayment(payload: unknown): GatewayPayment | null {
    const payment = asRecord(asRecord(asRecord(payload)?.payload)?.payment);
    return toGatewayPayment(payment?.entity);
  }

  private async request(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
  ): Promise<Record<string, unknown>> {
    if (!this.isConfigured()) {
      throw new AppException(
        HttpStatus.SERVICE_UNAVAILABLE,
        ErrorCode.PaymentsNotConfigured,
        'Online payments are not available at the moment',
      );
    }
    const { keyId, keySecret, apiBaseUrl } = this.config.razorpay;
    const headers: Record<string, string> = {
      Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`,
      Accept: 'application/json',
    };
    const init: RequestInit = {
      method,
      headers,
      signal: AbortSignal.timeout(this.config.gatewayTimeoutMs),
    };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    let response: Response;
    try {
      response = await fetch(`${apiBaseUrl.replace(/\/+$/, '')}${path}`, init);
    } catch (error) {
      this.logger.warn(
        { path: path.split('/')[1], reason: (error as Error).name },
        'Payment gateway request failed',
      );
      throw this.gatewayError('The payment gateway could not be reached');
    }

    const parsed: unknown = await response.json().catch(() => null);
    const json = asRecord(parsed);
    if (!response.ok || !json) {
      const code = stringOrNull(asRecord(json?.error)?.code);
      this.logger.warn(
        {
          path: path.split('/')[1],
          status: response.status,
          gatewayErrorCode: code,
        },
        'Payment gateway returned an error',
      );
      throw this.gatewayError('The payment gateway rejected the request');
    }
    return json;
  }

  private gatewayError(message: string): AppException {
    return new AppException(
      HttpStatus.BAD_GATEWAY,
      ErrorCode.PaymentGatewayError,
      message,
    );
  }
}
