/** A gateway order: the amount the customer is asked to pay. */
export interface GatewayOrder {
  id: string;
  /** In minor units (paise). */
  amountMinor: number;
  currency: string;
  receipt: string | null;
}

export type GatewayPaymentStatus =
  'created' | 'authorized' | 'captured' | 'refunded' | 'failed';

/** The gateway's own record of a payment: the only source of truth for money received. */
export interface GatewayPayment {
  id: string;
  orderId: string | null;
  /** In minor units (paise). */
  amountMinor: number;
  currency: string;
  status: GatewayPaymentStatus;
  /** Non-sensitive details kept for support (method, bank or wallet name, error code). */
  method: string | null;
  errorCode: string | null;
  errorDescription: string | null;
}

/** What the browser needs to open the gateway's checkout for an order. */
export interface CheckoutDetails {
  gateway: string;
  /** The gateway's PUBLIC key id (never the secret). */
  keyId: string;
  orderId: string;
  amountMinor: number;
  currency: string;
}

export interface CreateOrderInput {
  amountMinor: number;
  currency: string;
  /** Our reference, e.g. the donation number. */
  receipt: string;
  /** Small, non-sensitive key/value notes stored on the gateway order. */
  notes: Record<string, string>;
}

/**
 * A payment gateway. Payment success is never taken from the browser: the
 * checkout signature only proves which payment the customer completed, and
 * its status and amount are then fetched from the gateway (or arrive in a
 * signed webhook).
 */
export interface PaymentGateway {
  readonly name: string;
  /** Whether online payments can be taken (keys configured). */
  isConfigured(): boolean;
  /** Whether webhooks can be verified (webhook secret configured). */
  webhooksConfigured(): boolean;
  publicKeyId(): string;
  createOrder(input: CreateOrderInput): Promise<GatewayOrder>;
  fetchPayment(paymentId: string): Promise<GatewayPayment>;
  /** Checks the signature the checkout returns for (orderId, paymentId). */
  verifyCheckoutSignature(
    orderId: string,
    paymentId: string,
    signature: string,
  ): boolean;
  /** Checks a webhook delivery's signature over the exact raw request body. */
  verifyWebhookSignature(rawBody: Buffer, signature: string): boolean;
  /** Reads a payment entity from a verified webhook payload. */
  parseWebhookPayment(payload: unknown): GatewayPayment | null;
}
