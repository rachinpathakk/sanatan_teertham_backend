import { toMinorUnits } from '../../common/utils/money.util';
import type { GatewayPayment } from './gateway/payment-gateway.interface';

/** Where a payment result came from: the browser's checkout (then fetched from the gateway) or a signed webhook. */
export type PaymentSource = 'checkout' | 'webhook';

/** What applying a gateway payment did. */
export type PaymentOutcome =
  | 'confirmed'
  | 'already_confirmed'
  | 'authorized'
  | 'failed'
  | 'requires_review'
  | 'ignored';

/** Shortens text for VARCHAR columns (failure reasons). */
export function truncate(text: string, length: number): string {
  return text.length > length ? `${text.slice(0, length - 1)}…` : text;
}

/**
 * Why a gateway payment does not settle the expected amount, or null when it
 * does: the currency and the exact amount in minor units must match.
 */
export function paymentMismatch(
  expected: { amount: string; currency: string },
  payment: GatewayPayment,
): string | null {
  if (payment.currency !== expected.currency)
    return 'CURRENCY_MISMATCH: paid in another currency';
  if (payment.amountMinor !== toMinorUnits(expected.amount))
    return 'AMOUNT_MISMATCH: paid amount differs';
  return null;
}

/** A failed payment's reason as stored (error code and description, at most 500 characters). */
export function failureReason(payment: GatewayPayment): string {
  return truncate(
    [payment.errorCode, payment.errorDescription].filter(Boolean).join(': ') ||
      'Payment failed',
    500,
  );
}

/** The non-sensitive details kept from a gateway payment. */
export function safeGatewayMetadata(
  payment: GatewayPayment,
): Record<string, unknown> {
  return {
    method: payment.method,
    gatewayStatus: payment.status,
    errorCode: payment.errorCode,
  };
}
