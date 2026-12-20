/** DI token of the active PaymentGateway implementation. */
export const PAYMENT_GATEWAY = Symbol('PAYMENT_GATEWAY');

export enum PaymentGatewayName {
  Razorpay = 'RAZORPAY',
  /** Donations received outside the gateway (cash, cheque, bank transfer, UPI to the trust's account). */
  Offline = 'OFFLINE',
}

/**
 * Status of one payment attempt (donation or event payment transaction).
 *   CREATED          gateway order created, no payment yet
 *   AUTHORIZED       paid but not yet captured by the gateway; not money received
 *   SUCCESS          captured and verified server-side; counts as received
 *   FAILED           the attempt failed
 *   REQUIRES_REVIEW  money may have moved but something does not match
 *                    (amount, currency, order, or a second payment): staff must check
 */
export enum PaymentTransactionStatus {
  Created = 'CREATED',
  Authorized = 'AUTHORIZED',
  Success = 'SUCCESS',
  Failed = 'FAILED',
  RequiresReview = 'REQUIRES_REVIEW',
}

/** Gateway webhook events this application acts on. */
export enum PaymentWebhookEventType {
  PaymentAuthorized = 'payment.authorized',
  PaymentCaptured = 'payment.captured',
  PaymentFailed = 'payment.failed',
  OrderPaid = 'order.paid',
}
