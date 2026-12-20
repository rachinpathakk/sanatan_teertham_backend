import request from 'supertest';
import type { App } from 'supertest/types';

import { SystemRole } from '../../src/common/enums/role.enum';
import {
  FAKE_KEY_ID,
  FAKE_KEY_SECRET,
  FAKE_WEBHOOK_SECRET,
  FakeRazorpay,
} from '../utils/fake-razorpay';
import { bearer, createStaff, type StaffAccount } from '../utils/fixtures';
import { createTestApp, truncateAll, type TestApp } from '../utils/test-app';

interface Checkout {
  donationId: string;
  status: string;
  checkout: { orderId: string; amountMinor: number; keyId: string };
}

/**
 * Donations (online verification, webhooks, no receipts), expenses and
 * the finance dashboard, over HTTP against the test database and a fake
 * Razorpay. The browser's claims are never trusted: only the (fake) gateway.
 */
describe('Donations, expenses and finance (e2e)', () => {
  const gateway = new FakeRazorpay();
  let testApp: TestApp;
  let server: App;

  beforeAll(async () => {
    const apiBaseUrl = await gateway.start();
    testApp = await createTestApp({
      payments: {
        keyId: FAKE_KEY_ID,
        keySecret: FAKE_KEY_SECRET,
        webhookSecret: FAKE_WEBHOOK_SECRET,
        apiBaseUrl,
      },
    });
    server = testApp.app.getHttpServer() as App;
  });

  beforeEach(async () => {
    gateway.reset();
    await truncateAll(testApp.sequelize);
  });

  afterAll(async () => {
    await testApp.close();
    await gateway.stop();
  });

  async function startDonation(amount = '1001.00'): Promise<Checkout> {
    const res = await request(server)
      .post('/api/v1/donations')
      .send({
        amount,
        donorName: 'Meera Devi',
        donorEmail: 'Meera@Example.test',
      })
      .expect(201);
    return res.body.data as Checkout;
  }

  const verify = (
    donationId: string,
    orderId: string,
    paymentId: string,
    signature?: string,
  ) =>
    request(server)
      .post(`/api/v1/donations/${donationId}/verify`)
      .send({
        gatewayOrderId: orderId,
        gatewayPaymentId: paymentId,
        signature: signature ?? gateway.checkoutSignature(orderId, paymentId),
      });

  const status = async (donationId: string) =>
    (
      await request(server)
        .get(`/api/v1/donations/${donationId}/status`)
        .expect(200)
    ).body.data as { status: string };

  const count = async (sql: string): Promise<number> => {
    const [rows] = await testApp.sequelize.query(sql);
    return Number((rows as Array<{ n: string }>)[0].n);
  };

  describe('online donation verification', () => {
    it('creates a PENDING donation and a gateway order for the exact amount', async () => {
      const checkout = await startDonation('1001.00');
      expect(checkout.status).toBe('PENDING');
      expect(checkout.checkout).toMatchObject({
        keyId: FAKE_KEY_ID,
        amountMinor: 100100,
      });
      expect(gateway.orders.get(checkout.checkout.orderId)?.amount).toBe(
        100100,
      );
    });

    it('accepts a donation without any name or email, or with only one of them', async () => {
      const give = async (body: Record<string, unknown>) =>
        (
          await request(server)
            .post('/api/v1/donations')
            .send({ amount: '51.00', ...body })
            .expect(201)
        ).body.data.donationId as string;
      const nobody = await give({});
      const blank = await give({ donorName: '  ' });
      const named = await give({ donorName: 'Ravi' });
      const mailed = await give({ donorEmail: 'ravi@example.test' });
      const [rows] = await testApp.sequelize.query(
        'SELECT id, donor_name, donor_email, donor_id FROM donations',
      );
      expect(rows).toHaveLength(4);
      const row = (id: string) =>
        (rows as Array<{ id: string }>).find((r) => r.id === id);
      for (const id of [nobody, blank])
        expect(row(id)).toMatchObject({ donor_name: null, donor_email: null });
      expect(row(named)).toMatchObject({ donor_name: 'Ravi', donor_id: null });
      expect(row(mailed)).toMatchObject({ donor_email: 'ravi@example.test' });
      expect(await count('SELECT count(*) AS n FROM donors')).toBe(0);

      // Nothing else is asked for, and nothing links the money to a temple.
      for (const extra of [
        { phone: '+91 98765 43210' },
        { donorPhone: '+91 98765 43210' },
        { templeId: nobody },
        { purpose: 'TEMPLE_DEVELOPMENT' },
      ])
        await request(server)
          .post('/api/v1/donations')
          .send({ amount: '51.00', ...extra })
          .expect(400);
      await request(server).post('/api/v1/donations').send({}).expect(400);
    });

    it('confirms the donation, without a receipt, when the gateway reports a captured payment', async () => {
      const { donationId, checkout } = await startDonation();
      gateway.setPayment({
        id: 'pay_good000001',
        order_id: checkout.orderId,
        amount: 100100,
        status: 'captured',
      });

      const res = await verify(
        donationId,
        checkout.orderId,
        'pay_good000001',
      ).expect(200);
      expect(res.body.data.status).toBe('SUCCESS');
      expect(res.body.data).not.toHaveProperty('receiptNumber');

      // Verifying again is idempotent: the money is recorded once.
      await verify(donationId, checkout.orderId, 'pay_good000001').expect(200);
      expect(
        await count(
          "SELECT count(*) AS n FROM donation_payment_transactions WHERE status = 'SUCCESS'",
        ),
      ).toBe(1);
      expect(await count('SELECT count(*) AS n FROM receipts')).toBe(0);
    });

    it('lists recent verified donations by amount and day only, newest first', async () => {
      const confirm = async (
        amount: string,
        minor: number,
        paymentId: string,
      ) => {
        const { donationId, checkout } = await startDonation(amount);
        gateway.setPayment({
          id: paymentId,
          order_id: checkout.orderId,
          amount: minor,
          status: 'captured',
        });
        await verify(donationId, checkout.orderId, paymentId).expect(200);
      };
      await confirm('501.00', 50100, 'pay_recent00001');
      await confirm('1001.00', 100100, 'pay_recent00002');
      await startDonation('2500.00'); // still PENDING: not listed

      const res = await request(server)
        .get('/api/v1/donations/recent-donations')
        .expect(200);
      const rows = res.body.data as Array<Record<string, unknown>>;
      expect(rows.map((row) => row.amount)).toEqual(['1001.00', '501.00']);
      for (const row of rows) {
        expect(Object.keys(row).sort()).toEqual([
          'amount',
          'currency',
          'receivedOn',
        ]);
        expect(row.receivedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      }
      const body = JSON.stringify(res.body);
      for (const secret of [
        'Meera',
        'meera@example.test',
        'pay_recent',
        'DON-',
      ])
        expect(body).not.toContain(secret);
    });

    it('the public status shows no donor details', async () => {
      const { donationId } = await startDonation();
      const res = await request(server)
        .get(`/api/v1/donations/${donationId}/status`)
        .expect(200);
      const body = JSON.stringify(res.body);
      expect(body).not.toContain('meera@example.test');
      expect(body).not.toContain('Meera');
    });

    it('rejects a forged checkout signature and leaves the donation PENDING', async () => {
      const { donationId, checkout } = await startDonation();
      gateway.setPayment({
        id: 'pay_forged00001',
        order_id: checkout.orderId,
        amount: 100100,
        status: 'captured',
      });

      const res = await verify(
        donationId,
        checkout.orderId,
        'pay_forged00001',
        'a'.repeat(64),
      ).expect(400);
      expect(res.body.errorCode).toBe('PAYMENT_SIGNATURE_INVALID');
      expect((await status(donationId)).status).toBe('PENDING');
    });

    it('does not trust a "successful" checkout when the gateway says the payment failed', async () => {
      const { donationId, checkout } = await startDonation();
      gateway.setPayment({
        id: 'pay_failed00001',
        order_id: checkout.orderId,
        amount: 100100,
        status: 'failed',
        error_code: 'BAD_REQUEST_ERROR',
        error_description: 'Payment declined',
      });

      await verify(donationId, checkout.orderId, 'pay_failed00001');
      const after = await status(donationId);
      expect(after.status).toBe('FAILED');
    });

    it('flags an amount mismatch for review instead of confirming', async () => {
      const { donationId, checkout } = await startDonation('1001.00');
      gateway.setPayment({
        id: 'pay_short000001',
        order_id: checkout.orderId,
        amount: 100,
        status: 'captured',
      });

      const res = await verify(
        donationId,
        checkout.orderId,
        'pay_short000001',
      ).expect(422);
      expect(res.body.errorCode).toBe('PAYMENT_VERIFICATION_FAILED');
      expect((await status(donationId)).status).toBe('PENDING');
      expect(
        await count(
          "SELECT count(*) AS n FROM donation_payment_transactions WHERE status = 'REQUIRES_REVIEW'",
        ),
      ).toBe(1);
    });

    it("rejects a payment that belongs to another donation's order", async () => {
      const first = await startDonation();
      const second = await startDonation();
      gateway.setPayment({
        id: 'pay_other000001',
        order_id: first.checkout.orderId,
        amount: 100100,
        status: 'captured',
      });

      await verify(
        second.donationId,
        second.checkout.orderId,
        'pay_other000001',
      ).expect(422);
      expect((await status(second.donationId)).status).toBe('PENDING');
    });
  });

  describe('payment webhooks', () => {
    it('confirms a donation once, even when the same event is delivered twice', async () => {
      const { donationId, checkout } = await startDonation();
      const payment = gateway.setPayment({
        id: 'pay_hook0000001',
        order_id: checkout.orderId,
        amount: 100100,
        status: 'captured',
      });
      const delivery = gateway.webhook(
        'payment.captured',
        payment,
        'evt_test_000001',
      );

      const first = await request(server)
        .post('/api/v1/webhooks/razorpay')
        .set(delivery.headers)
        .send(delivery.body)
        .expect(200);
      expect(first.body).toMatchObject({ received: true, status: 'processed' });
      const again = await request(server)
        .post('/api/v1/webhooks/razorpay')
        .set(delivery.headers)
        .send(delivery.body)
        .expect(200);
      expect(again.body).toMatchObject({ received: true, status: 'duplicate' });

      expect((await status(donationId)).status).toBe('SUCCESS');
      expect(
        await count(
          "SELECT count(*) AS n FROM donation_payment_transactions WHERE status = 'SUCCESS'",
        ),
      ).toBe(1);
    });

    it('rejects a webhook with an invalid signature and changes nothing', async () => {
      const { donationId, checkout } = await startDonation();
      const payment = gateway.setPayment({
        id: 'pay_hook0000002',
        order_id: checkout.orderId,
        amount: 100100,
        status: 'captured',
      });
      const delivery = gateway.webhook(
        'payment.captured',
        payment,
        'evt_test_000002',
      );

      const res = await request(server)
        .post('/api/v1/webhooks/razorpay')
        .set({ ...delivery.headers, 'X-Razorpay-Signature': 'b'.repeat(64) })
        .send(delivery.body)
        .expect(400);
      expect(res.body.errorCode).toBe('WEBHOOK_SIGNATURE_INVALID');
      expect((await status(donationId)).status).toBe('PENDING');
    });
  });

  describe('the donations page of administrators', () => {
    it('lists donations with their reference and counts only successful ones as received', async () => {
      const accountant = await createStaff(testApp, [SystemRole.Accountant]);
      const auth = { Authorization: bearer(accountant) };
      const paid = await startDonation('1001.00');
      gateway.setPayment({
        id: 'pay_list0000001',
        order_id: paid.checkout.orderId,
        amount: 100100,
        status: 'captured',
      });
      await verify(
        paid.donationId,
        paid.checkout.orderId,
        'pay_list0000001',
      ).expect(200);
      await startDonation('250.00');
      const refused = await startDonation('99.00');
      gateway.setPayment({
        id: 'pay_list0000003',
        order_id: refused.checkout.orderId,
        amount: 9900,
        status: 'failed',
      });
      await verify(
        refused.donationId,
        refused.checkout.orderId,
        'pay_list0000003',
      );

      const totals = await request(server)
        .get('/api/v1/admin/donations/totals')
        .set(auth)
        .expect(200);
      expect(totals.body.data).toEqual({
        currency: 'INR',
        successful: { count: 1, total: '1001.00' },
        pending: { count: 1, total: '250.00' },
        failed: { count: 1, total: '99.00' },
      });
      const list = await request(server)
        .get('/api/v1/admin/donations?search=meera&status=SUCCESS')
        .set(auth)
        .expect(200);
      expect(list.body.data).toEqual([
        expect.objectContaining({
          amount: '1001.00',
          donorName: 'Meera Devi',
          donorEmail: 'meera@example.test',
          transactionReference: 'pay_list0000001',
        }),
      ]);
      const corrected = await request(server)
        .patch(`/api/v1/admin/donations/${paid.donationId}`)
        .set(auth)
        .send({ donorName: null })
        .expect(200);
      expect(corrected.body.data.donorName).toBeNull();
      await request(server)
        .patch(`/api/v1/admin/donations/${paid.donationId}`)
        .set(auth)
        .send({ amount: '1.00' })
        .expect(400);

      // Donor and receipt management are gone, and the page needs donations.read.
      for (const path of ['donors', 'receipts'])
        await request(server)
          .get(`/api/v1/admin/${path}`)
          .set(auth)
          .expect(404);
      await request(server).get('/api/v1/admin/donations/totals').expect(401);
    });
  });

  describe('expenses and the finance dashboard', () => {
    let accountant: StaffAccount;
    let admin: StaffAccount;
    let categoryId: string;
    const yesterday = new Date(Date.now() - 86_400_000)
      .toISOString()
      .slice(0, 10);

    beforeEach(async () => {
      accountant = await createStaff(testApp, [SystemRole.Accountant]);
      admin = await createStaff(testApp, [SystemRole.Admin]);
      const [rows] = await testApp.sequelize.query(
        'SELECT id FROM expense_categories ORDER BY code LIMIT 1',
      );
      categoryId = (rows as Array<{ id: string }>)[0].id;
    });

    async function createExpense(
      by: StaffAccount,
      amount: string,
    ): Promise<string> {
      const res = await request(server)
        .post('/api/v1/admin/expenses')
        .set('Authorization', bearer(by))
        .send({
          expenseCategoryId: categoryId,
          title: 'Electricity bill',
          amount,
          expenseDate: yesterday,
        })
        .expect(201);
      return res.body.data.id as string;
    }

    it('records, edits and removes an expense directly, keeping the financial record', async () => {
      const id = await createExpense(admin, '500.00');
      const auth = { Authorization: bearer(admin) };
      const total = async () =>
        (
          await request(server)
            .get('/api/v1/admin/finance/summary')
            .set(auth)
            .expect(200)
        ).body.data.recordedExpenses as unknown;
      expect(await total()).toEqual({ count: 1, total: '500.00' });

      const edited = await request(server)
        .patch(`/api/v1/admin/expenses/${id}`)
        .set(auth)
        .send({ amount: '450.75', title: 'Electricity bill, December' })
        .expect(200);
      expect(edited.body.data).toMatchObject({
        amount: '450.75',
        title: 'Electricity bill, December',
        isPublic: false,
      });
      for (const gone of [
        'vendorName',
        'invoiceNumber',
        'paymentMethod',
        'approvedBy',
        'createdBy',
        'supportingDocument',
      ])
        expect(edited.body.data).not.toHaveProperty(gone);
      // Vendor, payment and approval details are no longer accepted.
      await request(server)
        .patch(`/api/v1/admin/expenses/${id}`)
        .set(auth)
        .send({ vendorName: 'x' })
        .expect(400);
      for (const action of ['submit', 'approve', 'reject', 'document'])
        await request(server)
          .post(`/api/v1/admin/expenses/${id}/${action}`)
          .set(auth)
          .expect(404);

      await request(server)
        .delete(`/api/v1/admin/expenses/${id}`)
        .set(auth)
        .expect(200);
      expect(await total()).toEqual({ count: 0, total: '0.00' });
      await request(server)
        .get(`/api/v1/admin/expenses/${id}`)
        .set(auth)
        .expect(404);
      expect(
        await count(
          "SELECT count(*) AS n FROM expenses WHERE status = 'VOIDED'",
        ),
      ).toBe(1);
    });

    it('needs an amount, a date, a category and a description; and expenses.manage', async () => {
      const full = {
        expenseCategoryId: categoryId,
        title: 'Stone',
        amount: '10.00',
        expenseDate: yesterday,
      };
      const post = (who: StaffAccount, body: object) =>
        request(server)
          .post('/api/v1/admin/expenses')
          .set('Authorization', bearer(who))
          .send(body);
      for (const key of Object.keys(full)) {
        const { [key as keyof typeof full]: _left, ...rest } = full;
        await post(accountant, rest).expect(400);
      }
      await post(accountant, { ...full, amount: '0.00' }).expect(400);
      await post(accountant, { ...full, amount: '1.005' }).expect(400);
      const manager = await createStaff(testApp, [SystemRole.ProjectManager]);
      await post(manager, full).expect(403);
      await post(accountant, full).expect(201);
    });

    it('reports successful donations minus recorded expenses, with event revenue separate', async () => {
      // Online donation confirmed by the gateway: 1001.00
      const { donationId, checkout } = await startDonation('1001.00');
      gateway.setPayment({
        id: 'pay_fin00000001',
        order_id: checkout.orderId,
        amount: 100100,
        status: 'captured',
      });
      await verify(donationId, checkout.orderId, 'pay_fin00000001').expect(200);
      // Offline cash donation recorded and confirmed: 5000.00
      const offline = await request(server)
        .post('/api/v1/admin/donations/offline')
        .set('Authorization', bearer(accountant))
        .send({
          amount: '5000.00',
          paymentMethod: 'CASH',
          donorName: 'Ravi Kumar',
        })
        .expect(201);
      await request(server)
        .post(
          `/api/v1/admin/donations/${offline.body.data.id as string}/confirm`,
        )
        .set('Authorization', bearer(accountant))
        .send({})
        .expect(200);
      // A donation still pending and one that failed: not counted.
      await startDonation('250.00');
      await createExpense(accountant, '1200.50');

      const res = await request(server)
        .get('/api/v1/admin/finance/summary')
        .set('Authorization', bearer(accountant))
        .expect(200);
      expect(res.body.data).toMatchObject({
        currency: 'INR',
        donationsReceived: { count: 2, total: '6001.00' },
        recordedExpenses: { count: 1, total: '1200.50' },
        recordedAccountingBalance: '4800.50',
        donationsPending: { count: 1, total: '250.00' },
        eventRevenue: { count: 0, total: '0.00' },
      });
    });

    it('shows the public nothing about expenses until the trust chooses to', async () => {
      const auth = { Authorization: bearer(admin) };
      const temple = await request(server)
        .post('/api/v1/admin/temples')
        .set(auth)
        .send({ name: 'Transparency Temple' })
        .expect(201);
      const templeId = temple.body.data.id as string;
      const expense = (
        amount: string,
        isPublic: boolean,
        tagged: string | null = templeId,
      ) =>
        request(server)
          .post('/api/v1/admin/expenses')
          .set('Authorization', bearer(accountant))
          .send({
            expenseCategoryId: categoryId,
            title: 'Stone work',
            amount,
            expenseDate: yesterday,
            templeId: tagged,
            isPublic,
          })
          .expect(201);
      await expense('300.00', true);
      await expense('200.00', false);
      await expense('70.00', true, null); // no temple to show it on
      const publicView = async (path: string) =>
        (await request(server).get(`/api/v1/transparency/${path}`).expect(200))
          .body.data as unknown;
      const showExpenses = (expensesPublic: boolean) =>
        request(server)
          .put(`/api/v1/admin/temples/${templeId}/budget`)
          .set(auth)
          .send({ assignedBudget: '1000.00', expensesPublic })
          .expect(200);

      // Marked public, but the temple shows no expenses yet.
      expect(await publicView('summary')).toEqual({
        currency: 'INR',
        from: null,
        to: null,
        donationsReceived: { count: 0, total: '0.00' },
        publishedExpenses: { count: 0, total: '0.00' },
      });
      expect(await publicView('expenses-by-temple')).toEqual([]);
      expect(await publicView('expenses-by-category')).toEqual([]);

      expect(await publicView('recent-expenses')).toEqual([]);

      await showExpenses(true);
      expect(await publicView('summary')).toMatchObject({
        publishedExpenses: { count: 1, total: '300.00' },
      });
      // Only the public expense of a temple that shows expenses, and only
      // what it was for, where, when and how much.
      expect(await publicView('recent-expenses')).toEqual([
        {
          title: 'Stone work',
          category: expect.any(String),
          templeName: 'Transparency Temple',
          templeSlug: expect.any(String),
          amount: '300.00',
          currency: 'INR',
          expenseDate: yesterday,
        },
      ]);
      expect(await publicView('expenses-by-temple')).toEqual([
        expect.objectContaining({ templeId, count: 1, total: '300.00' }),
      ]);
      const yearly = JSON.stringify(await publicView('yearly'));
      expect(yearly).toContain('300.00');
      for (const internal of ['500.00', '570.00', 'eventRevenue', 'net'])
        expect(yearly).not.toContain(internal);

      // A hidden temple shows nothing.
      await testApp.sequelize.query(
        `UPDATE temples SET publication_status = 'ARCHIVED' WHERE id = :id`,
        { replacements: { id: templeId } },
      );
      expect(await publicView('expenses-by-temple')).toEqual([]);

      const internal = await request(server)
        .get('/api/v1/admin/finance/expenses-by-temple')
        .set(auth)
        .expect(200);
      expect(internal.body.data).toEqual([
        expect.objectContaining({ templeId, count: 2, total: '500.00' }),
      ]);
    });

    it('serves the same public figures at /donations and /transparency', async () => {
      for (const path of [
        'summary',
        'monthly',
        'yearly',
        'expenses-by-category',
        'expenses-by-temple',
        'recent-donations',
        'recent-expenses',
      ]) {
        const [donations, legacy] = await Promise.all([
          request(server).get(`/api/v1/donations/${path}`).expect(200),
          request(server).get(`/api/v1/transparency/${path}`).expect(200),
        ]);
        expect(donations.body.data).toEqual(legacy.body.data);
      }
    });

    it('keeps the dashboard behind finance.read', async () => {
      const editor = await createStaff(testApp, [SystemRole.ContentEditor]);
      await request(server).get('/api/v1/admin/finance/summary').expect(401);
      await request(server)
        .get('/api/v1/admin/finance/summary')
        .set('Authorization', bearer(editor))
        .expect(403);
    });
  });
});
