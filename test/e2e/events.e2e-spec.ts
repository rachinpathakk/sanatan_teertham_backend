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

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64, 1),
]);

interface Registration {
  registrationId: string;
  registrationStatus: string;
  paymentStatus: string;
  amountDue: string | null;
  checkout: { orderId: string; amountMinor: number } | null;
}

/**
 * Events and announcements: created in one request and public at once, filters,
 * permissions, concurrency-safe capacity, and event payments (never trusted from
 * the browser, summarised per event, kept apart from donations).
 */
describe('Events (e2e)', () => {
  const gateway = new FakeRazorpay();
  let testApp: TestApp;
  let server: App;
  let admin: StaffAccount;

  const day = 86_400_000;
  const inDays = (n: number) => new Date(Date.now() + n * day).toISOString();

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
    admin = await createStaff(testApp, [SystemRole.Admin]);
  });

  afterAll(async () => {
    await testApp.close();
    await gateway.stop();
  });

  const create = (body: Record<string, unknown>, who = admin) =>
    request(server)
      .post('/api/v1/admin/events')
      .set('Authorization', bearer(who))
      .send(body);

  /** An event that takes registrations, 10 days from now. */
  async function openEvent(options: {
    entryType: string;
    maxParticipants?: number;
    price?: string;
  }): Promise<{ id: string; slug: string }> {
    const res = await create({
      title: `Satsang ${Math.random().toString(36).slice(2, 7)}`,
      startDateTime: inDays(10),
      endDateTime: inDays(11),
      ...options,
    }).expect(201);
    expect(res.body.data.status).toBe('REGISTRATION_OPEN');
    return res.body.data as { id: string; slug: string };
  }

  const register = (slug: string, n: number) =>
    request(server)
      .post(`/api/v1/events/${slug}/registrations`)
      .send({
        participantName: `Devotee ${n}`,
        email: `devotee${n}@example.test`,
        numberOfParticipants: 1,
      });

  describe('creating events and announcements', () => {
    it('creates a whole event in one request, public at once', async () => {
      const temple = await request(server)
        .post('/api/v1/admin/temples')
        .set('Authorization', bearer(admin))
        .send({ name: 'Ram Mandir', city: 'Ayodhya' })
        .expect(201);
      const upload = async () =>
        (
          await request(server)
            .post('/api/v1/admin/media')
            .set('Authorization', bearer(admin))
            .attach('file', PNG, 'p.png')
            .expect(201)
        ).body.data.id as string;
      const [cover, photo] = [await upload(), await upload()];
      const res = await create({
        title: 'Ram Navami Utsav',
        shortDescription: 'Nine days of katha',
        eventType: 'FESTIVAL',
        startDateTime: inDays(5),
        templeIds: [temple.body.data.id],
        locationName: 'Town Hall',
        locationAddress: '1 Main Road, Ayodhya',
        featuredImageMediaId: cover,
        galleryMediaIds: [photo],
        guests: [{ name: 'Acharya Ji', designation: 'Kathavachak' }],
      }).expect(201);
      expect(res.body.data).toMatchObject({
        kind: 'EVENT',
        entryType: 'FREE',
        status: 'PUBLISHED',
        price: null,
        endDateTime: null,
        registrationRequired: false,
      });

      const page = await request(server)
        .get(`/api/v1/events/${res.body.data.slug as string}`)
        .expect(200);
      expect(page.body.data).toMatchObject({
        title: 'Ram Navami Utsav',
        venues: [
          { venueType: 'TEMPLE', temple: { name: 'Ram Mandir' } },
          {
            venueType: 'CUSTOM',
            venueName: 'Town Hall',
            address: '1 Main Road, Ayodhya',
          },
        ],
        guests: [{ name: 'Acharya Ji', designation: 'Kathavachak' }],
        media: [{ mediaId: photo, kind: 'IMAGE' }],
      });
      // A free event takes no registrations.
      await register(page.body.data.slug as string, 1).expect(422);

      // Edits replace the places and leave the rest.
      const edited = await request(server)
        .patch(`/api/v1/admin/events/${res.body.data.id as string}`)
        .set('Authorization', bearer(admin))
        .send({ templeIds: [], locationAddress: null })
        .expect(200);
      expect(edited.body.data.venues).toEqual([
        expect.objectContaining({ venueName: 'Town Hall', address: null }),
      ]);
      expect(edited.body.data.title).toBe('Ram Navami Utsav');
    });

    it('has no drafts, and refuses unfinished records instead', async () => {
      await create({ title: 'No date' }).expect(422);
      await create({ title: 'No text', kind: 'ANNOUNCEMENT' }).expect(422);
      await create({
        title: 'No price',
        entryType: 'PAID',
        startDateTime: inDays(1),
      }).expect(422);
      await create({
        title: 'Free with a price',
        price: '10.00',
        startDateTime: inDays(1),
      }).expect(422);
      await create({
        title: 'Announcement with registration',
        kind: 'ANNOUNCEMENT',
        shortDescription: 'x',
        entryType: 'REGISTRATION_REQUIRED',
      }).expect(422);
      await create({
        title: 'Draft',
        status: 'DRAFT',
        startDateTime: inDays(1),
      }).expect(400);
      const { id } = await openEvent({ entryType: 'REGISTRATION_REQUIRED' });
      for (const action of ['publish', 'unpublish'])
        await request(server)
          .post(`/api/v1/admin/events/${id}/${action}`)
          .set('Authorization', bearer(admin))
          .expect(404);
      expect(
        (await request(server).get('/api/v1/events').expect(200)).body.data,
      ).toHaveLength(1);
    });

    it('lists announcements without a date, and filters by time', async () => {
      const make = async (title: string, body: Record<string, unknown>) =>
        create({ title, ...body }).expect(201);
      await make('Coming', { startDateTime: inDays(3) });
      await make('Going on', {
        startDateTime: inDays(-1),
        endDateTime: inDays(1),
      });
      await make('Over', {
        startDateTime: inDays(-5),
        endDateTime: inDays(-4),
      });
      // No end given: over after its day.
      await make('Over without end', { startDateTime: inDays(-3) });
      const notice = await make('Office closed on Monday', {
        kind: 'ANNOUNCEMENT',
        description: 'The office is closed for the festival.',
      });
      expect(notice.body.data).toMatchObject({
        startDateTime: null,
        status: 'PUBLISHED',
        publishedAt: expect.any(String),
      });
      const titles = async (when: string) =>
        (
          (await request(server).get(`/api/v1/events?when=${when}`).expect(200))
            .body.data as Array<{ title: string }>
        ).map((e) => e.title);
      expect(await titles('upcoming')).toEqual(['Coming']);
      expect(await titles('ongoing')).toEqual(['Going on']);
      expect(await titles('past')).toEqual(['Over without end', 'Over']);
      expect(await titles('announcements')).toEqual([
        'Office closed on Monday',
      ]);
      expect(await titles('all')).toEqual([
        'Coming',
        'Office closed on Monday',
        'Going on',
        'Over without end',
        'Over',
      ]);
      await request(server)
        .get(`/api/v1/events/${notice.body.data.slug as string}`)
        .expect(200);
      // Nothing to cancel on an announcement; it can be deleted.
      const path = `/api/v1/admin/events/${notice.body.data.id as string}`;
      await request(server)
        .post(`${path}/cancel`)
        .set('Authorization', bearer(admin))
        .send({ reason: 'x' })
        .expect(422);
      await request(server)
        .delete(path)
        .set('Authorization', bearer(admin))
        .expect(200);
      expect(await titles('announcements')).toEqual([]);
    });

    it('lets SUPER_ADMIN and ADMIN manage events, and nobody else', async () => {
      const body = { title: 'Janmashtami', startDateTime: inDays(5) };
      const superAdmin = await createStaff(testApp, [SystemRole.SuperAdmin]);
      const editor = await createStaff(testApp, [SystemRole.ContentEditor]);
      await create(body, superAdmin).expect(201);
      await create(body, admin).expect(201);
      const denied = await create(body, editor).expect(403);
      expect(denied.body.errorCode).toBe('INSUFFICIENT_PERMISSIONS');
      await request(server).post('/api/v1/admin/events').send(body).expect(401);
    });

    it('keeps an event with registrations: cancel it instead, and its entry type is fixed', async () => {
      const event = await openEvent({ entryType: 'REGISTRATION_REQUIRED' });
      const path = `/api/v1/admin/events/${event.id}`;
      const auth = { Authorization: bearer(admin) };
      const paid = await request(server)
        .patch(path)
        .set(auth)
        .send({ entryType: 'PAID', price: '99.50' })
        .expect(200);
      expect(paid.body.data).toMatchObject({ price: '99.50', currency: 'INR' });
      await request(server)
        .patch(path)
        .set(auth)
        .send({ entryType: 'REGISTRATION_REQUIRED' })
        .expect(200);
      await register(event.slug, 1).expect(201);
      await request(server).delete(path).set(auth).expect(409);
      await request(server)
        .patch(path)
        .set(auth)
        .send({ entryType: 'FREE' })
        .expect(422);
      await request(server)
        .post(`${path}/close-registration`)
        .set(auth)
        .expect(200);
      await register(event.slug, 2).expect(422);
      await request(server)
        .post(`${path}/cancel`)
        .set(auth)
        .send({ reason: 'Heavy rain' })
        .expect(200);
      const page = await request(server)
        .get(`/api/v1/events/${event.slug}`)
        .expect(200);
      expect(page.body.data).toMatchObject({
        status: 'CANCELLED',
        cancellationReason: 'Heavy rain',
      });
    });
  });

  describe('capacity under concurrency', () => {
    it('never over-books a free event: extra registrations are waitlisted', async () => {
      const event = await openEvent({
        entryType: 'REGISTRATION_REQUIRED',
        maxParticipants: 3,
      });

      const responses = await Promise.all(
        Array.from({ length: 10 }, (_, i) => register(event.slug, i)),
      );
      expect(responses.every((r) => r.status === 201)).toBe(true);
      const statuses = responses.map(
        (r) => (r.body.data as Registration).registrationStatus,
      );
      expect(statuses.filter((s) => s === 'CONFIRMED')).toHaveLength(3);
      expect(statuses.filter((s) => s === 'WAITLISTED')).toHaveLength(7);

      const [rows] = await testApp.sequelize.query(
        'SELECT reserved_participants AS n FROM events WHERE id = :id',
        {
          replacements: { id: event.id },
        },
      );
      expect((rows as Array<{ n: number }>)[0].n).toBe(3);
    });

    it('never sells more paid places than the event has', async () => {
      const event = await openEvent({
        entryType: 'PAID',
        maxParticipants: 2,
        price: '500.00',
      });

      const responses = await Promise.all(
        Array.from({ length: 8 }, (_, i) => register(event.slug, i)),
      );
      const created = responses.filter((r) => r.status === 201);
      expect(created).toHaveLength(2);
      expect(responses.filter((r) => r.status === 409)).toHaveLength(6);
      for (const r of created) {
        expect(r.body.data).toMatchObject({
          registrationStatus: 'PENDING',
          paymentStatus: 'PENDING',
          amountDue: '500.00',
        });
      }
    });

    it('rejects a second active registration with the same email', async () => {
      const event = await openEvent({
        entryType: 'REGISTRATION_REQUIRED',
        maxParticipants: 10,
      });
      await register(event.slug, 1).expect(201);
      const again = await register(event.slug, 1).expect(409);
      expect(again.body.errorCode).toBe('ALREADY_REGISTERED');
    });
  });

  describe('event payments', () => {
    it('confirms a paid registration only from the gateway, and reports it as event revenue, not donations', async () => {
      const event = await openEvent({
        entryType: 'PAID',
        maxParticipants: 10,
        price: '500.00',
      });
      const reg = (await register(event.slug, 1).expect(201)).body
        .data as Registration;
      expect(reg.checkout).toMatchObject({ amountMinor: 50000 });
      const orderId = reg.checkout!.orderId;

      // A forged signature changes nothing.
      await request(server)
        .post(`/api/v1/event-registrations/${reg.registrationId}/verify`)
        .send({
          gatewayOrderId: orderId,
          gatewayPaymentId: 'pay_evt00000001',
          signature: 'c'.repeat(64),
        })
        .expect(400);

      gateway.setPayment({
        id: 'pay_evt00000001',
        order_id: orderId,
        amount: 50000,
        status: 'captured',
      });
      const verified = await request(server)
        .post(`/api/v1/event-registrations/${reg.registrationId}/verify`)
        .send({
          gatewayOrderId: orderId,
          gatewayPaymentId: 'pay_evt00000001',
          signature: gateway.checkoutSignature(orderId, 'pay_evt00000001'),
        })
        .expect(200);
      expect(verified.body.data).toMatchObject({
        registrationStatus: 'CONFIRMED',
        paymentStatus: 'PAID',
      });

      // The webhook for the same payment, twice: applied at most once.
      const payment = gateway.setPayment({
        id: 'pay_evt00000001',
        order_id: orderId,
        amount: 50000,
        status: 'captured',
      });
      const delivery = gateway.webhook(
        'payment.captured',
        payment,
        'evt_event_000001',
      );
      await request(server)
        .post('/api/v1/webhooks/razorpay')
        .set(delivery.headers)
        .send(delivery.body)
        .expect(200);
      const dup = await request(server)
        .post('/api/v1/webhooks/razorpay')
        .set(delivery.headers)
        .send(delivery.body)
        .expect(200);
      expect(dup.body.status).toBe('duplicate');

      const accountant = await createStaff(testApp, [SystemRole.Accountant]);
      const summary = await request(server)
        .get('/api/v1/admin/finance/summary')
        .set('Authorization', bearer(accountant))
        .expect(200);
      expect(summary.body.data).toMatchObject({
        eventRevenue: { count: 1, total: '500.00' },
        donationsReceived: { count: 0, total: '0.00' },
        recordedAccountingBalance: '0.00',
      });
    });

    it('summarises payments per event: only verified ones are collected', async () => {
      const event = await openEvent({ entryType: 'PAID', price: '250.00' });
      const other = await openEvent({ entryType: 'PAID', price: '90.00' });
      const start = async (slug: string, n: number) =>
        (await register(slug, n).expect(201)).body.data as Registration;
      const pay = async (
        reg: Registration,
        id: string,
        status: 'captured' | 'failed',
      ) => {
        const orderId = reg.checkout!.orderId;
        gateway.setPayment({
          id,
          order_id: orderId,
          amount: reg.checkout!.amountMinor,
          status,
        });
        await request(server)
          .post(`/api/v1/event-registrations/${reg.registrationId}/verify`)
          .send({
            gatewayOrderId: orderId,
            gatewayPaymentId: id,
            signature: gateway.checkoutSignature(orderId, id),
          });
      };
      const paid = await start(event.slug, 1);
      await pay(paid, 'pay_sum00000001', 'captured');
      await pay(await start(event.slug, 2), 'pay_sum00000002', 'failed');
      await start(event.slug, 3); // still paying
      const lapsed = await start(event.slug, 4); // never paid in time
      await testApp.sequelize.query(
        `UPDATE event_registrations SET hold_expires_at = now() - interval '1 hour' WHERE id = :id`,
        { replacements: { id: lapsed.registrationId } },
      );
      await pay(await start(other.slug, 5), 'pay_sum00000005', 'captured');

      const accountant = await createStaff(testApp, [SystemRole.Accountant]);
      const auth = { Authorization: bearer(accountant) };
      const summary = async (query = '') =>
        (
          await request(server)
            .get(`/api/v1/admin/event-payments/summary${query}`)
            .set(auth)
            .expect(200)
        ).body.data as Record<string, unknown>;
      expect(await summary(`?eventId=${event.id}`)).toEqual({
        currency: 'INR',
        successful: { count: 1, total: '250.00' },
        pending: { count: 1, total: '250.00' },
        failed: { count: 2, total: '500.00' },
        needsReview: { count: 0, total: '0.00' },
      });
      expect(await summary()).toMatchObject({
        successful: { count: 2, total: '340.00' },
      });

      const list = await request(server)
        .get(
          `/api/v1/admin/event-payments?eventId=${event.id}&outcome=SUCCESSFUL`,
        )
        .set(auth)
        .expect(200);
      expect(list.body.data).toEqual([
        expect.objectContaining({
          outcome: 'SUCCESSFUL',
          amount: '250.00',
          registrationNumber: expect.stringMatching(/^REG-/),
          gatewayPaymentId: 'pay_sum00000001',
          eventTitle: expect.stringContaining('Satsang'),
        }),
      ]);
      const failed = await request(server)
        .get(`/api/v1/admin/event-payments?eventId=${event.id}&outcome=FAILED`)
        .set(auth)
        .expect(200);
      expect(failed.body.data).toHaveLength(2);

      const editor = await createStaff(testApp, [SystemRole.ContentEditor]);
      await request(server)
        .get('/api/v1/admin/event-payments/summary')
        .set('Authorization', bearer(editor))
        .expect(403);
    });

    it('a public registration status never exposes the participant', async () => {
      const event = await openEvent({
        entryType: 'REGISTRATION_REQUIRED',
        maxParticipants: 10,
      });
      const reg = (await register(event.slug, 7).expect(201)).body
        .data as Registration;
      const res = await request(server)
        .get(`/api/v1/event-registrations/${reg.registrationId}/status`)
        .expect(200);
      expect(JSON.stringify(res.body)).not.toContain('devotee7@example.test');
      expect(JSON.stringify(res.body)).not.toContain('Devotee 7');
    });
  });
});
