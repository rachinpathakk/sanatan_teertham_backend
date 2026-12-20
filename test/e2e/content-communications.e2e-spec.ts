import { QueryTypes } from 'sequelize';
import request from 'supertest';
import type { App } from 'supertest/types';

import { SystemRole } from '../../src/common/enums/role.enum';
import { bearer, createStaff, type StaffAccount } from '../utils/fixtures';
import { createTestApp, truncateAll, type TestApp } from '../utils/test-app';

/**
 * Website content (only PUBLISHED content is public) and communications
 * (public forms; private data readable by authorised staff only).
 */
describe('Content and communications (e2e)', () => {
  let testApp: TestApp;
  let server: App;
  let editor: StaffAccount;
  let admin: StaffAccount;

  beforeAll(async () => {
    testApp = await createTestApp();
    server = testApp.app.getHttpServer() as App;
  });

  beforeEach(async () => {
    await truncateAll(testApp.sequelize);
    editor = await createStaff(testApp, [SystemRole.ContentEditor]);
    admin = await createStaff(testApp, [SystemRole.Admin]);
  });

  afterAll(() => testApp.close());

  describe('public content shows only published records', () => {
    it('pages: the texts of built-in pages are read-only, and only published ones show', async () => {
      const auth = { Authorization: bearer(editor) };
      await testApp.sequelize.query(
        `INSERT INTO pages (id, title, slug, page_type, content, status, published_at)
         VALUES (gen_random_uuid(), 'Welcome', 'welcome', 'HOME', '<p>Jai Shri Ram</p>', 'PUBLISHED', now()),
                (gen_random_uuid(), 'About Us', 'about', 'STANDARD', 'x', 'ARCHIVED', NULL)`,
      );
      const home = await request(server).get('/api/v1/pages/home').expect(200);
      expect(home.body.data).toMatchObject({
        title: 'Welcome',
        slug: 'welcome',
      });
      expect(home.body.data).not.toHaveProperty('status');
      await request(server).get('/api/v1/pages/about').expect(404);
      // There is no page editor.
      await request(server).get('/api/v1/admin/pages').set(auth).expect(404);
      await request(server)
        .post('/api/v1/admin/pages')
        .set(auth)
        .send({ title: 'X', content: 'x' })
        .expect(404);
    });

    it('articles: public as soon as created, with only the fields a story needs', async () => {
      const auth = { Authorization: bearer(editor) };
      const categories = (
        await request(server).get('/api/v1/categories').expect(200)
      ).body.data as Array<{ id: string; slug: string }>;
      const categoryId = categories.find((c) => c.slug === 'stories')!.id;
      const story = {
        title: 'Diwali at the temple',
        excerpt: 'A night of lamps',
        content: 'Lamps everywhere',
        categoryId,
      };
      const post = (body: Record<string, unknown>) =>
        request(server).post('/api/v1/admin/articles').set(auth).send(body);

      // Nothing unfinished is published.
      for (const key of Object.keys(story)) {
        const { [key as keyof typeof story]: _left, ...rest } = story;
        await post(rest).expect(400);
      }
      // No SEO, section, type or draft fields any more.
      for (const extra of [
        { seoDescription: 'x' },
        { section: 'NEWS' },
        { articleType: 'ARTICLE' },
        { status: 'DRAFT' },
      ])
        await post({ ...story, ...extra }).expect(400);
      const created = await post({
        ...story,
        authorName: 'Meera',
        publishedAt: '2026-11-01T00:00:00+05:30',
      }).expect(201);
      const id = created.body.data.id as string;
      expect(created.body.data).toMatchObject({
        status: 'PUBLISHED',
        slug: 'diwali-at-the-temple',
        publishedAt: '2026-10-31T18:30:00.000Z',
      });
      await post({ ...story, publishedAt: '2999-01-01T00:00:00Z' }).expect(422);

      const byCategory = await request(server)
        .get('/api/v1/articles?category=stories')
        .expect(200);
      expect(
        (byCategory.body.data as Array<{ slug: string }>).map((a) => a.slug),
      ).toEqual(['diwali-at-the-temple']);
      const detail = await request(server)
        .get('/api/v1/articles/diwali-at-the-temple')
        .expect(200);
      expect(detail.body.data.categories).toEqual([
        expect.objectContaining({ slug: 'stories' }),
      ]);

      for (const action of ['publish', 'unpublish', 'archive'])
        await request(server)
          .post(`/api/v1/admin/articles/${id}/${action}`)
          .set(auth)
          .expect(404);

      // An article hidden by an earlier version can be shown or deleted.
      await testApp.sequelize.query(
        `UPDATE articles SET status = 'ARCHIVED' WHERE id = :id`,
        { replacements: { id } },
      );
      await request(server)
        .get('/api/v1/articles/diwali-at-the-temple')
        .expect(404);
      await request(server)
        .post(`/api/v1/admin/articles/${id}/restore`)
        .set(auth)
        .expect(200);
      await request(server)
        .get('/api/v1/articles/diwali-at-the-temple')
        .expect(200);
      await request(server)
        .delete(`/api/v1/admin/articles/${id}`)
        .set(auth)
        .expect(200);
      expect(
        (await request(server).get('/api/v1/articles').expect(200)).body.data,
      ).toEqual([]);
    });

    it('temples: public as soon as created; CLOSED stays public; legacy ARCHIVED is hidden until restored', async () => {
      const temple = await request(server)
        .post('/api/v1/admin/temples')
        .set('Authorization', bearer(admin))
        .send({
          name: 'Shri Ram Mandir',
          addressLine1: 'Ghat Road',
          city: 'Ayodhya',
          state: 'Uttar Pradesh',
          country: 'India',
        })
        .expect(201);
      const slug = temple.body.data.slug as string;
      const id = temple.body.data.id as string;
      expect(temple.body.data.publicationStatus).toBe('PUBLISHED');
      // Public immediately, even with no facilities, policies or schedules.
      await request(server).get(`/api/v1/temples/${slug}`).expect(200);
      expect(
        (await request(server).get('/api/v1/temples').expect(200)).body.meta
          .pagination.totalItems,
      ).toBe(1);

      // The draft/publish workflow is gone.
      for (const action of ['publish', 'unpublish', 'archive']) {
        await request(server)
          .post(`/api/v1/admin/temples/${id}/${action}`)
          .set('Authorization', bearer(admin))
          .expect(404);
      }

      // Visitor status: a closed temple stays visible, marked closed with its reason.
      const closed = await request(server)
        .post(`/api/v1/admin/temples/${id}/visitor-status`)
        .set('Authorization', bearer(admin))
        .send({
          status: 'PERMANENTLY_CLOSED',
          closureReason: 'Moved to the new site',
          note: 'Trust decision',
        })
        .expect(200);
      expect(closed.body.data.operationalStatus).toBe('PERMANENTLY_CLOSED');
      const page = await request(server)
        .get(`/api/v1/temples/${slug}`)
        .expect(200);
      expect(page.body.data).toMatchObject({
        operationalStatus: 'PERMANENTLY_CLOSED',
        closureReason: 'Moved to the new site',
      });
      const history = await testApp.sequelize.query<{ action: string }>(
        `SELECT action FROM audit_logs WHERE entity_id = :id AND action = 'temple.visitor_status_changed'`,
        { replacements: { id }, type: QueryTypes.SELECT },
      );
      expect(history).toHaveLength(1);

      // A role with temples.manage but not temples.change_status cannot change it, and PATCH never can.
      await testApp.sequelize.query(
        `INSERT INTO roles (code, name, description, is_system) VALUES ('TEMPLE_EDITOR', 'Temple editor', 'test', false);
         INSERT INTO role_permissions (role_id, permission_id)
         SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
         WHERE r.code = 'TEMPLE_EDITOR' AND p.code IN ('temples.read', 'temples.manage')`,
      );
      const templeEditor = await createStaff(testApp, ['TEMPLE_EDITOR']);
      await request(server)
        .patch(`/api/v1/admin/temples/${id}`)
        .set('Authorization', bearer(templeEditor))
        .send({ operationalStatus: 'OPEN' })
        .expect(400);
      await request(server)
        .post(`/api/v1/admin/temples/${id}/visitor-status`)
        .set('Authorization', bearer(templeEditor))
        .send({ status: 'OPEN' })
        .expect(403);
      await request(server)
        .patch(`/api/v1/admin/temples/${id}`)
        .set('Authorization', bearer(templeEditor))
        .send({ description: 'Updated by the temple editor' })
        .expect(200);

      // Ordinary admins cannot delete temples permanently.
      await request(server)
        .delete(`/api/v1/admin/temples/${id}`)
        .set('Authorization', bearer(admin))
        .expect(403);

      // A temple archived under the old workflow stays hidden until restored.
      await testApp.sequelize.query(
        `UPDATE temples SET publication_status = 'ARCHIVED' WHERE id = :id`,
        {
          replacements: { id },
        },
      );
      await request(server).get(`/api/v1/temples/${slug}`).expect(404);
      await request(server)
        .post(`/api/v1/admin/temples/${id}/restore`)
        .set('Authorization', bearer(admin))
        .expect(200);
      await request(server).get(`/api/v1/temples/${slug}`).expect(200);
    });

    it('content management needs content permissions', async () => {
      const accountant = await createStaff(testApp, [SystemRole.Accountant]);
      await request(server)
        .post('/api/v1/admin/categories')
        .send({ name: 'X' })
        .expect(401);
      await request(server)
        .post('/api/v1/admin/categories')
        .set('Authorization', bearer(accountant))
        .send({ name: 'X' })
        .expect(403);
    });
  });

  describe('complaints and contact inquiries', () => {
    const complaint = {
      complainantName: 'Sita Sharma',
      email: 'sita@example.test',
      phone: '+91 91234 56789',
      category: 'CLEANLINESS',
      subject: 'Washrooms not cleaned',
      description:
        'The washrooms near the north gate were not cleaned on Sunday.',
    };

    it('files a complaint and returns only its number and progress', async () => {
      const res = await request(server)
        .post('/api/v1/complaints')
        .send(complaint)
        .expect(201);
      expect(res.body.data).toMatchObject({
        complaintNumber: expect.stringMatching(/^CMP-\d{4}-\d{6}$/),
        status: 'SUBMITTED',
      });
      const body = JSON.stringify(res.body);
      for (const secret of [
        'Sita',
        'sita@example.test',
        '91234',
        'washrooms near',
      ])
        expect(body).not.toContain(secret);
    });

    it('requires an email or a phone', async () => {
      const { email: _email, phone: _phone, ...anonymous } = complaint;
      await request(server)
        .post('/api/v1/complaints')
        .send(anonymous)
        .expect(400);
    });

    it('status lookup needs the matching email or phone; every mismatch is the same 404', async () => {
      const filed = await request(server)
        .post('/api/v1/complaints')
        .send(complaint)
        .expect(201);
      const complaintNumber = filed.body.data.complaintNumber as string;

      const wrongEmail = await request(server)
        .post('/api/v1/complaints/status')
        .send({ complaintNumber, email: 'other@example.test' })
        .expect(404);
      const unknown = await request(server)
        .post('/api/v1/complaints/status')
        .send({
          complaintNumber: 'CMP-2000-999999',
          email: 'sita@example.test',
        })
        .expect(404);
      expect(wrongEmail.body.message).toBe(unknown.body.message);

      const byEmail = await request(server)
        .post('/api/v1/complaints/status')
        .send({ complaintNumber, email: 'SITA@example.test' })
        .expect(200);
      expect(byEmail.body.data).toMatchObject({
        complaintNumber,
        status: 'SUBMITTED',
      });
      expect(JSON.stringify(byEmail.body)).not.toContain('Sita');
      await request(server)
        .post('/api/v1/complaints/status')
        .send({ complaintNumber, phone: '+919123456789' })
        .expect(200);
    });

    it('only staff with complaints permissions can read and resolve complaints', async () => {
      const filed = await request(server)
        .post('/api/v1/complaints')
        .send(complaint)
        .expect(201);
      const [rows] = await testApp.sequelize.query(
        'SELECT id FROM complaints WHERE complaint_number = :n',
        {
          replacements: { n: filed.body.data.complaintNumber as string },
        },
      );
      const id = (rows as Array<{ id: string }>)[0].id;

      await request(server).get('/api/v1/admin/complaints').expect(401);
      await request(server)
        .get('/api/v1/admin/complaints')
        .set('Authorization', bearer(editor))
        .expect(403);
      const list = await request(server)
        .get('/api/v1/admin/complaints')
        .set('Authorization', bearer(admin))
        .expect(200);
      expect(list.body.data[0]).toMatchObject({
        complainantName: 'Sita Sharma',
        email: 'sita@example.test',
      });

      // Final statuses need resolution notes, which stay internal.
      await request(server)
        .post(`/api/v1/admin/complaints/${id}/status`)
        .set('Authorization', bearer(admin))
        .send({ status: 'RESOLVED' })
        .expect(422);
      await request(server)
        .post(`/api/v1/admin/complaints/${id}/status`)
        .set('Authorization', bearer(admin))
        .send({
          status: 'RESOLVED',
          resolutionNotes: 'Cleaning staff rota fixed',
        })
        .expect(200);
      const lookup = await request(server)
        .post('/api/v1/complaints/status')
        .send({
          complaintNumber: filed.body.data.complaintNumber as string,
          email: 'sita@example.test',
        })
        .expect(200);
      expect(lookup.body.data.status).toBe('RESOLVED');
      expect(JSON.stringify(lookup.body)).not.toContain('rota');
      // CLOSED is terminal.
      await request(server)
        .post(`/api/v1/admin/complaints/${id}/status`)
        .set('Authorization', bearer(admin))
        .send({
          status: 'CLOSED',
          resolutionNotes: 'Confirmed with the devotee',
        })
        .expect(200);
      await request(server)
        .post(`/api/v1/admin/complaints/${id}/status`)
        .set('Authorization', bearer(admin))
        .send({ status: 'IN_PROGRESS' })
        .expect(409);
    });

    it('contact messages are accepted publicly but readable only with contact_inquiries.read', async () => {
      const sent = await request(server)
        .post('/api/v1/contact-inquiries')
        .send({
          name: 'Gopal',
          email: 'gopal@example.test',
          subject: 'Volunteering',
          message: 'How can I help?',
        })
        .expect(201);
      expect(sent.body.data).toEqual({ received: true });

      await request(server)
        .get('/api/v1/admin/contact-inquiries')
        .set('Authorization', bearer(editor))
        .expect(403);
      const list = await request(server)
        .get('/api/v1/admin/contact-inquiries')
        .set('Authorization', bearer(admin))
        .expect(200);
      expect(list.body.data[0]).toMatchObject({ name: 'Gopal', status: 'NEW' });

      // The audit trail records the event without the sender's details.
      const [rows] = await testApp.sequelize.query(
        "SELECT changes, metadata FROM audit_logs WHERE action = 'contact_inquiry.received'",
      );
      expect(JSON.stringify(rows)).not.toContain('gopal@example.test');
    });
  });
});
