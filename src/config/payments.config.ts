import { registerAs } from '@nestjs/config';

/**
 * Payment gateway (Razorpay). Online payments are disabled, and the payment
 * endpoints answer 503 PAYMENTS_NOT_CONFIGURED, until the key id and key
 * secret are set. Webhooks additionally need the webhook secret.
 */
export const paymentsConfig = registerAs('payments', () => ({
  razorpay: {
    keyId: process.env.RAZORPAY_KEY_ID ?? '',
    keySecret: process.env.RAZORPAY_KEY_SECRET ?? '',
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET ?? '',
    apiBaseUrl:
      process.env.RAZORPAY_API_BASE_URL ?? 'https://api.razorpay.com/v1',
  },
  gatewayTimeoutMs: Number(process.env.PAYMENT_GATEWAY_TIMEOUT_MS ?? 10000),
  /** How long a pending paid event registration holds its seats. */
  registrationHoldMinutes: Number(
    process.env.EVENT_REGISTRATION_HOLD_MINUTES ?? 30,
  ),
}));

export type PaymentsConfig = ReturnType<typeof paymentsConfig>;
