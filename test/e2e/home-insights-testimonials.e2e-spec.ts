import { QueryTypes } from 'sequelize';
import request from 'supertest';
import type { App } from 'supertest/types';

import { SystemRole } from '../../src/common/enums/role.enum';
import { bearer, createStaff, type StaffAccount } from '../utils/fixtures';
import { createTestApp, truncateAll, type TestApp } from '../utils/test-app';

/**
 * Homepage summary, Insights & Stories, and testimonials
 * (public submission, moderation, public visibility and permissions).
 */
describe('Home, insights and testimonials (e2e)', () => {
  let testApp: TestApp;
  let server: App;
  let editor: StaffAccount;
  let admin: StaffAccount;
  let accountant: StaffAccount;

  beforeAll(async () => {
    testApp = await createTestApp();
    server = testApp.app.getHttpServer() as App;
  });

  beforeEach(async () => {
    await truncateAll(testApp.sequelize);
    editor = await createStaff(testApp, [SystemRole.ContentEditor]);
    admin = await createStaff(testApp, [SystemRole.Admin]);
    accountant = await createStaff(testApp, [SystemRole.Accountant]);
  });

  afterAll(() => testApp.close());

  const as = (who: StaffAccount) => ({ Authorization: bearer(who) });

  const story = {
    displayName: 'Meera',
    title: 'A calm darshan',
    content:
      'The temple was peaceful and the volunteers guided every family with care.',
    location: 'Pune',
    context: 'VISITOR_EXPERIENCE',
    email: 'meera@example.com',
    consentToPublish: true,
  };

  async function createArticle(
    body: Record<string, unknown>,
  ): Promise<{ id: string; slug: string }> {
    const [category] = await testApp.sequelize.query<{ id: string }>(
      'SELECT id FROM categories ORDER BY display_order LIMIT 1',
      { type: QueryTypes.SELECT },
    );
    const res = await request(server)
      .post('/api/v1/admin/articles')
      .set(as(editor))
      .send({
        excerpt: 'In short',
        content: '<p>Text</p>',
        categoryId: category.id,
        ...body,
      })
      .expect(201);
    return res.body.data as { id: string; slug: string };
  }

  describe('Insights & Stories', () => {
    it('lists articles newest first, without the former news articles', async () => {
      const older = await createArticle({
        title: 'Why temples matter',
        publishedAt: '2026-01-01T00:00:00Z',
        authorName: 'Editorial team',
        content: `<p>${'word '.repeat(450)}</p>`,
      });
      const newer = await createArticle({ title: 'Meaning of seva' });
      const former = await createArticle({ title: 'Bhoomi pujan announced' });
      await testApp.sequelize.query(
        `UPDATE articles SET section = 'NEWS' WHERE id = :id`,
        { replacements: { id: former.id } },
      );
      const slugs = async (query = '') =>
        (
          (await request(server).get(`/api/v1/articles?${query}`).expect(200))
            .body.data as Array<{ slug: string }>
        ).map((a) => a.slug);
      expect(await slugs()).toEqual([newer.slug, older.slug]);
      expect(await slugs(`exclude=${newer.slug}`)).toEqual([older.slug]);
      await request(server).get(`/api/v1/articles/${former.slug}`).expect(404);

      const detail = await request(server)
        .get(`/api/v1/articles/${older.slug}`)
        .expect(200);
      expect(detail.body.data).toMatchObject({
        authorName: 'Editorial team',
        readingMinutes: 3,
      });
    });
  });

  describe('testimonials', () => {
    it('never publishes a submission until it is approved', async () => {
      const res = await request(server)
        .post('/api/v1/testimonials')
        .send(story)
        .expect(201);
      expect(JSON.stringify(res.body)).not.toContain('meera@example.com');
      expect(res.body.data.received).toBe(true);

      const publicList = await request(server)
        .get('/api/v1/testimonials')
        .expect(200);
      expect(publicList.body.data).toEqual([]);

      const pending = await request(server)
        .get('/api/v1/admin/testimonials?moderationStatus=PENDING')
        .set(as(editor))
        .expect(200);
      expect(pending.body.data).toHaveLength(1);
      expect(pending.body.data[0]).toMatchObject({
        displayName: 'Meera',
        submitterEmail: 'meera@example.com',
        consentToPublish: true,
        moderationStatus: 'PENDING',
        publishedAt: null,
      });
    });

    it('validates submissions and requires consent', async () => {
      await request(server)
        .post('/api/v1/testimonials')
        .send({ ...story, consentToPublish: false })
        .expect(400);
      const withoutConsent: Partial<typeof story> = { ...story };
      delete withoutConsent.consentToPublish;
      await request(server)
        .post('/api/v1/testimonials')
        .send(withoutConsent)
        .expect(400);
      await request(server)
        .post('/api/v1/testimonials')
        .send({ ...story, content: 'Too short' })
        .expect(400);
      await request(server)
        .post('/api/v1/testimonials')
        .send({ ...story, context: 'UNKNOWN' })
        .expect(400);
      await request(server)
        .post('/api/v1/testimonials')
        .send({ ...story, email: 'not-an-email' })
        .expect(400);

      // The spam trap: accepted, but nothing is stored.
      await request(server)
        .post('/api/v1/testimonials')
        .send({ ...story, website: 'https://spam.example' })
        .expect(201);
      const all = await request(server)
        .get('/api/v1/admin/testimonials')
        .set(as(editor))
        .expect(200);
      expect(all.body.data).toEqual([]);
    });

    it('shows approved ones publicly, hides rejected ones, and audits moderation', async () => {
      for (const name of ['Meera', 'Arjun']) {
        await request(server)
          .post('/api/v1/testimonials')
          .send({ ...story, displayName: name })
          .expect(201);
      }
      const list = await request(server)
        .get('/api/v1/admin/testimonials')
        .set(as(editor))
        .expect(200);
      const id = (name: string) =>
        (
          list.body.data.find(
            (t: { displayName: string }) => t.displayName === name,
          ) as { id: string }
        ).id;

      // Featuring needs it to be published first.
      await request(server)
        .patch(`/api/v1/admin/testimonials/${id('Meera')}`)
        .set(as(editor))
        .send({ isFeatured: true })
        .expect(409);

      await request(server)
        .post(`/api/v1/admin/testimonials/${id('Meera')}/approve`)
        .set(as(editor))
        .send({ note: 'Checked with the family' })
        .expect(200);
      await request(server)
        .post(`/api/v1/admin/testimonials/${id('Arjun')}/reject`)
        .set(as(editor))
        .send({})
        .expect(200);
      await request(server)
        .patch(`/api/v1/admin/testimonials/${id('Meera')}`)
        .set(as(editor))
        .send({ isFeatured: true, displayOrder: 1 })
        .expect(200);

      const shown = await request(server)
        .get('/api/v1/testimonials')
        .expect(200);
      expect(shown.body.data).toHaveLength(1);
      expect(shown.body.data[0]).toMatchObject({
        displayName: 'Meera',
        isFeatured: true,
        location: 'Pune',
      });
      const text = JSON.stringify(shown.body);
      for (const secret of [
        'meera@example.com',
        'submitterEmail',
        'moderationNote',
        'Checked with the family',
        'moderatedBy',
      ])
        expect(text).not.toContain(secret);

      // Withdrawn consent takes it off the website at once.
      await request(server)
        .patch(`/api/v1/admin/testimonials/${id('Meera')}`)
        .set(as(editor))
        .send({ consentToPublish: false })
        .expect(200);
      expect(
        (await request(server).get('/api/v1/testimonials').expect(200)).body
          .data,
      ).toEqual([]);
      // And it cannot be published again without consent.
      await request(server)
        .post(`/api/v1/admin/testimonials/${id('Meera')}/publish`)
        .set(as(editor))
        .expect(422);

      const audit = await testApp.sequelize.query<{
        action: string;
        changes: unknown;
      }>(
        "SELECT action, changes FROM audit_logs WHERE entity_type = 'Testimonial' ORDER BY created_at",
        { type: 'SELECT' as never },
      );
      expect(audit.map((row) => row.action)).toEqual(
        expect.arrayContaining([
          'testimonial.approved',
          'testimonial.rejected',
          'testimonial.updated',
        ]),
      );
      expect(JSON.stringify(audit)).not.toContain('meera@example.com');
    });

    it('enforces permissions on the staff routes', async () => {
      await request(server).get('/api/v1/admin/testimonials').expect(401);
      await request(server)
        .get('/api/v1/admin/testimonials')
        .set(as(accountant))
        .expect(403);
      const created = await request(server)
        .post('/api/v1/admin/testimonials')
        .set(as(admin))
        .send({ ...story, email: undefined })
        .expect(201);
      expect(created.body.data.moderationStatus).toBe('PENDING');
      await request(server)
        .post(
          `/api/v1/admin/testimonials/${created.body.data.id as string}/approve`,
        )
        .set(as(accountant))
        .send({})
        .expect(403);
      await request(server)
        .delete(`/api/v1/admin/testimonials/${created.body.data.id as string}`)
        .set(as(admin))
        .expect(200);
    });
  });

  describe('GET /home/summary', () => {
    /** A temple with a development status. */
    async function temple(name: string, status?: string): Promise<void> {
      const res = await request(server)
        .post('/api/v1/admin/temples')
        .set(as(admin))
        .send({ name })
        .expect(201);
      if (status)
        await request(server)
          .post(
            `/api/v1/admin/temples/${res.body.data.id as string}/development-status`,
          )
          .set(as(admin))
          .send({
            status,
            description: 'What is happening',
            effectiveDate: '2024-01-15',
          })
          .expect(200);
    }

    it('is empty, not invented, when nothing is recorded', async () => {
      const res = await request(server).get('/api/v1/home/summary').expect(200);
      expect(res.body).toMatchObject({ success: true, statusCode: 200 });
      expect(res.body.data).toMatchObject({
        development: {
          completed: 0,
          ongoing: 0,
          upcoming: 0,
          onHold: 0,
        },
        finance: {
          donationsReceived: { count: 0, total: '0.00' },
          publishedExpenses: { count: 0, total: '0.00' },
          lastRecordedAt: null,
        },
        testimonials: [],
        insights: [],
        slides: { hero: [], about: [] },
        temples: { completed: 0, ongoing: 0, open: 0, temporarilyClosed: 0 },
        completedTemples: [],
        ongoingTemples: [],
        testimonialStats: { total: 0, rated: 0, average: null },
      });
      expect(res.body.data).not.toHaveProperty('news');
    });

    it('counts published temples by development status', async () => {
      await temple('New site'); // LAND_PURCHASED -> upcoming
      await temple('Hall works', 'UNDER_RENOVATION');
      await temple('Finished shrine', 'COMPLETED');
      await temple('Paused hall', 'ON_HOLD');

      const { data } = (
        await request(server).get('/api/v1/home/summary').expect(200)
      ).body;
      expect(data.development).toEqual({
        completed: 1,
        ongoing: 1,
        upcoming: 1,
        onHold: 1,
      });
      expect(data).not.toHaveProperty('completedProjects');
      expect(data).not.toHaveProperty('projects');

      // The sliders follow the temples page filters.
      expect(data.temples).toEqual({
        completed: 1,
        ongoing: 3,
        open: 0,
        temporarilyClosed: 0,
      });
      expect(data.completedTemples).toEqual([
        expect.objectContaining({
          kind: 'TEMPLE',
          name: 'Finished shrine',
          developmentStatus: 'COMPLETED',
          operationalStatus: 'NOT_OPEN',
        }),
      ]);
      expect(data.completedTemples[0]).not.toHaveProperty('description');
      expect(
        data.ongoingTemples.map((p: { name: string }) => p.name).sort(),
      ).toEqual(['Hall works', 'New site', 'Paused hall']);
    });

    it('reports verified donations only, without donor details', async () => {
      const offline = await request(server)
        .post('/api/v1/admin/donations/offline')
        .set(as(accountant))
        .send({
          amount: '5000.00',
          paymentMethod: 'CASH',
          donorName: 'Ravi Kumar',
        })
        .expect(201);
      // Recorded but not yet confirmed: not counted.
      await request(server)
        .post('/api/v1/admin/donations/offline')
        .set(as(accountant))
        .send({
          amount: '700.00',
          paymentMethod: 'CASH',
          donorName: 'Pending Donor',
        })
        .expect(201);
      await request(server)
        .post(
          `/api/v1/admin/donations/${offline.body.data.id as string}/confirm`,
        )
        .set(as(accountant))
        .send({})
        .expect(200);

      const res = await request(server).get('/api/v1/home/summary').expect(200);
      expect(res.body.data.finance).toMatchObject({
        currency: 'INR',
        donationsReceived: { count: 1, total: '5000.00' },
        publishedExpenses: { count: 0, total: '0.00' },
      });
      expect(res.body.data.finance.lastRecordedAt).not.toBeNull();
      const text = JSON.stringify(res.body);
      for (const secret of [
        'Ravi Kumar',
        'Pending Donor',
        'Balance',
        'balance',
      ])
        expect(text).not.toContain(secret);
    });

    it('shows the newest stories, and testimonials only once approved', async () => {
      await createArticle({ title: 'On dharma' });
      await request(server)
        .post('/api/v1/testimonials')
        .send(story)
        .expect(201);

      const before = (
        await request(server).get('/api/v1/home/summary').expect(200)
      ).body.data;
      expect(before.testimonials).toEqual([]);
      expect(before.insights.map((a: { title: string }) => a.title)).toEqual([
        'On dharma',
      ]);
      expect(before.insights[0]).not.toHaveProperty('content');
    });

    it('shows active hero slides and About photos managed by staff', async () => {
      const slide = (body: Record<string, unknown>, who = editor) =>
        request(server)
          .post('/api/v1/admin/home-slides')
          .set(as(who))
          .send(body);

      const second = await slide({
        title: 'Our Pillars',
        description: 'Seva, sanskriti and shiksha.',
        displayOrder: 2,
      }).expect(201);
      await slide({
        eyebrow: 'सनातन परंपरा • सेवा • संस्कृति',
        title: 'Our Mission',
        ctaLabel: 'Donate Now',
        ctaLink: '/donate',
        displayOrder: 1,
      }).expect(201);
      await slide({ title: 'Hidden', isActive: false }).expect(201);
      await slide({ title: 'Trust volunteers', placement: 'ABOUT' }).expect(
        201,
      );

      // A button needs both parts, and links stay on this site or https.
      await slide({ title: 'Half button', ctaLabel: 'Go' }).expect(422);
      await slide({
        title: 'Bad link',
        ctaLabel: 'Go',
        ctaLink: 'javascript:alert(1)',
      }).expect(400);
      await slide({
        title: 'Other site',
        ctaLabel: 'Go',
        ctaLink: '//evil.example',
      }).expect(400);
      await slide({ title: 'No permission' }, accountant).expect(403);
      await request(server)
        .post('/api/v1/admin/home-slides')
        .send({ title: 'Anonymous' })
        .expect(401);

      const { data } = (
        await request(server).get('/api/v1/home/summary').expect(200)
      ).body;
      expect(data.slides.hero.map((s: { title: string }) => s.title)).toEqual([
        'Our Mission',
        'Our Pillars',
      ]);
      expect(data.slides.hero[0]).toMatchObject({
        eyebrow: 'सनातन परंपरा • सेवा • संस्कृति',
        ctaLabel: 'Donate Now',
        ctaLink: '/donate',
        imageUrl: null,
      });
      expect(data.slides.hero[0]).not.toHaveProperty('isActive');
      expect(data.slides.about.map((s: { title: string }) => s.title)).toEqual([
        'Trust volunteers',
      ]);

      // Hiding a slide takes it off the homepage; the change is audited.
      const id = second.body.data.id as string;
      await request(server)
        .patch(`/api/v1/admin/home-slides/${id}`)
        .set(as(editor))
        .send({ isActive: false })
        .expect(200);
      const after = (
        await request(server).get('/api/v1/home/summary').expect(200)
      ).body.data;
      expect(after.slides.hero).toHaveLength(1);
      const [log] = await testApp.sequelize.query<{ action: string }>(
        `SELECT action FROM audit_logs WHERE entity_id = :id ORDER BY created_at DESC LIMIT 1`,
        { replacements: { id }, type: QueryTypes.SELECT },
      );
      expect(log?.action).toBe('home_slide.updated');

      const list = await request(server)
        .get('/api/v1/admin/home-slides?placement=HERO')
        .set(as(editor))
        .expect(200);
      expect(list.body.data).toHaveLength(3);
      await request(server)
        .delete(`/api/v1/admin/home-slides/${id}`)
        .set(as(editor))
        .expect(200);
      await request(server)
        .get(`/api/v1/admin/home-slides/${id}`)
        .set(as(editor))
        .expect(404);
    });

    it('averages the ratings of published testimonials only', async () => {
      const submit = (body: Record<string, unknown>) =>
        request(server)
          .post('/api/v1/testimonials')
          .send({ ...story, ...body });
      await submit({ rating: 6 }).expect(400);
      await submit({ rating: 0 }).expect(400);
      await submit({ displayName: 'Five', rating: 5 }).expect(201);
      await submit({ displayName: 'Four', rating: 4 }).expect(201);
      await submit({ displayName: 'Unrated' }).expect(201);
      await submit({ displayName: 'Pending one', rating: 1 }).expect(201);

      const pending = (
        await request(server)
          .get('/api/v1/admin/testimonials')
          .set(as(editor))
          .expect(200)
      ).body.data as Array<{ id: string; displayName: string }>;
      for (const row of pending.filter((t) => t.displayName !== 'Pending one'))
        await request(server)
          .post(`/api/v1/admin/testimonials/${row.id}/approve`)
          .set(as(editor))
          .send({})
          .expect(200);

      const stats = await request(server)
        .get('/api/v1/testimonials/stats')
        .expect(200);
      expect(stats.body.data).toEqual({
        total: 3,
        rated: 2,
        average: 4.5,
        distribution: { '1': 0, '2': 0, '3': 0, '4': 1, '5': 1 },
      });
      const { data } = (
        await request(server).get('/api/v1/home/summary').expect(200)
      ).body;
      expect(data.testimonialStats).toMatchObject({ total: 3, average: 4.5 });
      expect(
        data.testimonials.find(
          (t: { displayName: string }) => t.displayName === 'Five',
        ),
      ).toMatchObject({ rating: 5 });
      expect(JSON.stringify(data)).not.toContain('meera@example.com');
    });
  });
});
