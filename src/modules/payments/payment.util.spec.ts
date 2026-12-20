import type { PaymentsConfig } from '../../config/payments.config';
import type { GatewayPayment } from './gateway/payment-gateway.interface';
import { RazorpayGateway } from './gateway/razorpay.gateway';
import { hmacSha256Hex, safeEqualHex } from './gateway/signature.util';
import {
  failureReason,
  paymentMismatch,
  safeGatewayMetadata,
  truncate,
} from './payment.util';

const payment = (overrides: Partial<GatewayPayment> = {}): GatewayPayment => ({
  id: 'pay_1',
  orderId: 'order_1',
  amountMinor: 100100,
  currency: 'INR',
  status: 'captured',
  method: 'upi',
  errorCode: null,
  errorDescription: null,
  ...overrides,
});

describe('paymentMismatch', () => {
  const expected = { amount: '1001.00', currency: 'INR' };

  it('accepts the exact amount in minor units and the same currency', () => {
    expect(paymentMismatch(expected, payment())).toBeNull();
  });

  it('flags a different amount, even by one paisa', () => {
    expect(paymentMismatch(expected, payment({ amountMinor: 100099 }))).toMatch(
      /^AMOUNT_MISMATCH/,
    );
    expect(paymentMismatch(expected, payment({ amountMinor: 1001 }))).toMatch(
      /^AMOUNT_MISMATCH/,
    );
  });

  it('flags another currency', () => {
    expect(paymentMismatch(expected, payment({ currency: 'USD' }))).toMatch(
      /^CURRENCY_MISMATCH/,
    );
  });
});

describe('failureReason / truncate / safeGatewayMetadata', () => {
  it('joins the error code and description, with a default', () => {
    expect(
      failureReason(
        payment({
          errorCode: 'BAD_REQUEST_ERROR',
          errorDescription: 'Card declined',
        }),
      ),
    ).toBe('BAD_REQUEST_ERROR: Card declined');
    expect(failureReason(payment())).toBe('Payment failed');
    expect(
      failureReason(payment({ errorDescription: 'x'.repeat(900) })),
    ).toHaveLength(500);
  });

  it('truncates with an ellipsis', () => {
    expect(truncate('abcdef', 4)).toBe('abc…');
    expect(truncate('abc', 4)).toBe('abc');
  });

  it('keeps only non-sensitive gateway details', () => {
    expect(
      safeGatewayMetadata(payment({ status: 'failed', errorCode: 'X' })),
    ).toEqual({
      method: 'upi',
      gatewayStatus: 'failed',
      errorCode: 'X',
    });
  });
});

describe('signatures', () => {
  const config: PaymentsConfig = {
    razorpay: {
      keyId: 'rzp_test_key',
      keySecret: 'key-secret',
      webhookSecret: 'hook-secret',
      apiBaseUrl: 'http://127.0.0.1:1',
    },
    gatewayTimeoutMs: 1000,
    registrationHoldMinutes: 30,
  };
  const gateway = new RazorpayGateway(config);

  it('compares digests in constant time and never throws on bad input', () => {
    const digest = hmacSha256Hex('s', 'data');
    expect(safeEqualHex(digest, digest)).toBe(true);
    expect(safeEqualHex(digest, digest.toUpperCase())).toBe(true);
    expect(safeEqualHex(digest, hmacSha256Hex('other', 'data'))).toBe(false);
    expect(safeEqualHex(digest, 'zz-not-hex')).toBe(false);
    expect(safeEqualHex(digest, digest.slice(0, 10))).toBe(false);
    expect(safeEqualHex(digest, undefined)).toBe(false);
  });

  it('accepts only a checkout signature made with the key secret over "order|payment"', () => {
    const valid = hmacSha256Hex('key-secret', 'order_1|pay_1');
    expect(gateway.verifyCheckoutSignature('order_1', 'pay_1', valid)).toBe(
      true,
    );
    expect(gateway.verifyCheckoutSignature('order_2', 'pay_1', valid)).toBe(
      false,
    );
    expect(
      gateway.verifyCheckoutSignature(
        'order_1',
        'pay_1',
        hmacSha256Hex('guess', 'order_1|pay_1'),
      ),
    ).toBe(false);
  });

  it('accepts only a webhook signature made with the webhook secret over the raw body', () => {
    const body = Buffer.from('{"event":"payment.captured"}');
    expect(
      gateway.verifyWebhookSignature(body, hmacSha256Hex('hook-secret', body)),
    ).toBe(true);
    expect(
      gateway.verifyWebhookSignature(
        Buffer.from('{"event":"payment.failed"}'),
        hmacSha256Hex('hook-secret', body),
      ),
    ).toBe(false);
  });

  it('rejects every signature while payments are not configured', () => {
    const unconfigured = new RazorpayGateway({
      ...config,
      razorpay: {
        ...config.razorpay,
        keyId: '',
        keySecret: '',
        webhookSecret: '',
      },
    });
    expect(
      unconfigured.verifyCheckoutSignature('o', 'p', hmacSha256Hex('', 'o|p')),
    ).toBe(false);
    expect(
      unconfigured.verifyWebhookSignature(
        Buffer.from('x'),
        hmacSha256Hex('', 'x'),
      ),
    ).toBe(false);
  });
});
