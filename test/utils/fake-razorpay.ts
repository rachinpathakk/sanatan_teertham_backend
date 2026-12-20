import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { hmacSha256Hex } from '../../src/modules/payments/gateway/signature.util';

export const FAKE_KEY_ID = 'rzp_test_fakekey';
export const FAKE_KEY_SECRET = 'fake-key-secret-for-tests-only';
export const FAKE_WEBHOOK_SECRET = 'fake-webhook-secret-for-tests-only';

export interface FakeOrder {
  id: string;
  amount: number;
  currency: string;
  receipt: string;
}

/**
 * A local stand-in for the Razorpay REST API (POST /orders, GET /payments/:id).
 * Tests decide what the "gateway" reports for each payment with setPayment():
 * that is the only source of truth the backend may trust.
 */
export class FakeRazorpay {
  readonly orders = new Map<string, FakeOrder>();
  private readonly payments = new Map<string, Record<string, unknown>>();
  private server?: Server;
  private sequence = 0;
  /** When true, POST /orders answers 500 (gateway outage). */
  failOrders = false;

  async start(): Promise<string> {
    this.server = createServer((req, res) => {
      void this.route(req).then(
        ({ status, body }) => {
          res.writeHead(status, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(body));
        },
        () => {
          res.writeHead(500);
          res.end();
        },
      );
    });
    await new Promise<void>((resolve) =>
      this.server!.listen(0, '127.0.0.1', resolve),
    );
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}/v1`;
  }

  async stop(): Promise<void> {
    await new Promise<void>((resolve) =>
      this.server ? this.server.close(() => resolve()) : resolve(),
    );
  }

  reset(): void {
    this.orders.clear();
    this.payments.clear();
    this.failOrders = false;
  }

  /** What GET /payments/:id returns from now on. */
  setPayment(entity: {
    id: string;
    order_id: string;
    amount: number;
    currency?: string;
    status: 'created' | 'authorized' | 'captured' | 'refunded' | 'failed';
    method?: string;
    error_code?: string;
    error_description?: string;
  }): Record<string, unknown> {
    const full = {
      entity: 'payment',
      currency: 'INR',
      method: 'upi',
      email: 'payer@example.test',
      ...entity,
    };
    this.payments.set(entity.id, full);
    return full;
  }

  /** The signature the real checkout would hand to the browser. */
  checkoutSignature(orderId: string, paymentId: string): string {
    return hmacSha256Hex(FAKE_KEY_SECRET, `${orderId}|${paymentId}`);
  }

  /** A signed webhook delivery: raw body plus headers. */
  webhook(
    event: string,
    payment: Record<string, unknown>,
    eventId?: string,
  ): { body: string; headers: Record<string, string> } {
    const body = JSON.stringify({
      entity: 'event',
      event,
      payload: { payment: { entity: payment } },
    });
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Razorpay-Signature': hmacSha256Hex(FAKE_WEBHOOK_SECRET, body),
    };
    if (eventId) headers['X-Razorpay-Event-Id'] = eventId;
    return { body, headers };
  }

  private async route(
    req: IncomingMessage,
  ): Promise<{ status: number; body: unknown }> {
    const expectedAuth = `Basic ${Buffer.from(`${FAKE_KEY_ID}:${FAKE_KEY_SECRET}`).toString('base64')}`;
    if (req.headers.authorization !== expectedAuth) {
      return {
        status: 401,
        body: {
          error: {
            code: 'BAD_REQUEST_ERROR',
            description: 'Authentication failed',
          },
        },
      };
    }
    const url = req.url ?? '';
    if (req.method === 'POST' && url === '/v1/orders') {
      if (this.failOrders)
        return { status: 500, body: { error: { code: 'SERVER_ERROR' } } };
      const input = JSON.parse(await readBody(req)) as {
        amount: number;
        currency: string;
        receipt: string;
      };
      this.sequence += 1;
      const order: FakeOrder = {
        id: `order_fake${String(this.sequence).padStart(8, '0')}`,
        amount: input.amount,
        currency: input.currency,
        receipt: input.receipt,
      };
      this.orders.set(order.id, order);
      return {
        status: 200,
        body: { ...order, entity: 'order', status: 'created' },
      };
    }
    const match = /^\/v1\/payments\/([A-Za-z0-9_]+)$/.exec(url);
    if (req.method === 'GET' && match) {
      const payment = this.payments.get(match[1]);
      return payment
        ? { status: 200, body: payment }
        : {
            status: 400,
            body: {
              error: {
                code: 'BAD_REQUEST_ERROR',
                description: 'The id provided does not exist',
              },
            },
          };
    }
    return { status: 404, body: { error: { code: 'NOT_FOUND' } } };
  }
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
