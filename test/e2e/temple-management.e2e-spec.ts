import { QueryTypes } from 'sequelize';
import request from 'supertest';
import type { App } from 'supertest/types';

import { SystemRole } from '../../src/common/enums/role.enum';
import { bearer, createStaff, type StaffAccount } from '../utils/fixtures';
import { createTestApp, truncateAll, type TestApp } from '../utils/test-app';

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64, 1),
]);
const PDF = Buffer.concat([
  Buffer.from('%PDF-1.4\n', 'latin1'),
  Buffer.alloc(64, 0x20),
  Buffer.from('\n%%EOF\n'),
]);

const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

/**
 * One temple record for the whole life of a temple: registered once
 * its land is purchased, its development plan, two independent
 * statuses with their public explanation, milestones and progress updates, the
 * assigned budget and expenses, visitor availability, the public page and
 * filters, the permissions around all of it, and the former projects.
 */
describe('Unified temple management (e2e)', () => {
  let testApp: TestApp;
  let server: App;
  let admin: StaffAccount;
  let accountant: StaffAccount;
  let manager: StaffAccount;
  let superAdmin: StaffAccount;
  let editor: StaffAccount;

  beforeAll(async () => {
    testApp = await createTestApp();
    server = testApp.app.getHttpServer() as App;
  });

  beforeEach(async () => {
    await truncateAll(testApp.sequelize);
    admin = await createStaff(testApp, [SystemRole.Admin]);
    accountant = await createStaff(testApp, [SystemRole.Accountant]);
    manager = await createStaff(testApp, [SystemRole.ProjectManager]);
    superAdmin = await createStaff(testApp, [SystemRole.SuperAdmin]);
    editor = await createStaff(testApp, [SystemRole.ContentEditor]);
  });

  afterAll(() => testApp.close());

  const as = (who: StaffAccount) => ({ Authorization: bearer(who) });

  async function upload(kind: 'image' | 'pdf'): Promise<string> {
    const res =
      kind === 'image'
        ? await request(server)
            .post('/api/v1/admin/media')
            .set(as(admin))
            .attach('file', PNG, 'p.png')
            .expect(201)
        : await request(server)
            .post('/api/v1/admin/media/documents')
            .set(as(admin))
            .attach('file', PDF, 'plan.pdf')
            .field('title', 'Approved plan')
            .expect(201);
    return res.body.data.id as string;
  }

  async function createTemple(
    body: Record<string, unknown> = {},
  ): Promise<{ id: string; slug: string }> {
    const res = await request(server)
      .post('/api/v1/admin/temples')
      .set(as(admin))
      .send({ name: 'Sri Rama Temple', ...body })
      .expect(201);
    return {
      id: res.body.data.id as string,
      slug: res.body.data.slug as string,
    };
  }

  const developmentStatus = (
    id: string,
    body: Record<string, unknown>,
    who = manager,
  ) =>
    request(server)
      .post(`/api/v1/admin/temples/${id}/development-status`)
      .set(as(who))
      .send(body);

  const visitorStatus = (
    id: string,
    body: Record<string, unknown>,
    who = admin,
  ) =>
    request(server)
      .post(`/api/v1/admin/temples/${id}/visitor-status`)
      .set(as(who))
      .send(body);

  /** A historical land record, written directly: no endpoint records land any more. */
  async function oldParcel(templeId: string): Promise<string> {
    const [row] = await testApp.sequelize.query<{ id: string }>(
      `INSERT INTO land_parcels (temple_id, survey_number, land_area, land_unit, address, is_public,
                                 public_description, document_references, notes)
       VALUES (:templeId, 'SURVEY-77', 2.5, 'ACRE', '12 Secret Lane', true, 'Plot beside the river',
               'Deed 99/2026', 'Seller: Mr Private')
       RETURNING id`,
      { replacements: { templeId }, type: QueryTypes.SELECT },
    );
    return row.id;
  }

  async function categoryId(): Promise<string> {
    const [row] = await testApp.sequelize.query<{ id: string }>(
      'SELECT id FROM expense_categories ORDER BY code LIMIT 1',
      { type: QueryTypes.SELECT },
    );
    return row.id;
  }

  /** An expense of the temple; it counts at once. */
  async function expense(
    templeId: string,
    amount: string,
    isPublic = false,
  ): Promise<string> {
    const res = await request(server)
      .post('/api/v1/admin/expenses')
      .set(as(accountant))
      .send({
        expenseCategoryId: await categoryId(),
        title: 'Foundation stone work',
        amount,
        expenseDate: yesterday,
        templeId,
        isPublic,
      })
      .expect(201);
    return res.body.data.id as string;
  }

  async function auditActions(entityId: string): Promise<string[]> {
    const rows = await testApp.sequelize.query<{ action: string }>(
      'SELECT action FROM audit_logs WHERE entity_id = :entityId ORDER BY created_at',
      { replacements: { entityId }, type: QueryTypes.SELECT },
    );
    return rows.map((row) => row.action);
  }

  describe('creating and updating a temple', () => {
    it('creates a temple from just a name, public at once as LAND_PURCHASED / NOT_OPEN', async () => {
      const res = await request(server)
        .post('/api/v1/admin/temples')
        .set(as(admin))
        .send({ name: 'Future Hanuman Mandir' })
        .expect(201);
      expect(res.body.data).toMatchObject({
        developmentStatus: 'LAND_PURCHASED',
        operationalStatus: 'NOT_OPEN',
        publicationStatus: 'PUBLISHED',
        addressLine1: null,
        city: null,
        closureReason: null,
        statusDescription: null,
        assignedBudget: null,
        budgetPublic: false,
        expensesPublic: false,
        remainingBudgetPublic: false,
      });
      const slug = res.body.data.slug as string;
      const page = await request(server)
        .get(`/api/v1/temples/${slug}`)
        .expect(200);
      expect(page.body.data).toMatchObject({
        developmentStatus: 'LAND_PURCHASED',
        operationalStatus: 'NOT_OPEN',
        milestones: [],
        recentUpdates: [],
        financialSummary: null,
      });
      expect(await auditActions(res.body.data.id as string)).toEqual([
        'temple.created',
      ]);
    });

    it('adds an existing temple as COMPLETED / OPEN, or a new one at any development status', async () => {
      const open = await createTemple({
        name: 'Old Shiv Mandir',
        addressLine1: 'Temple street',
        city: 'Varanasi',
        state: 'Uttar Pradesh',
        country: 'India',
        developmentStatus: 'COMPLETED',
        operationalStatus: 'OPEN',
      });
      const page = await request(server)
        .get(`/api/v1/temples/${open.slug}`)
        .expect(200);
      expect(page.body.data).toMatchObject({
        developmentStatus: 'COMPLETED',
        operationalStatus: 'OPEN',
      });
      await request(server)
        .post('/api/v1/admin/temples')
        .set(as(admin))
        .send({ name: 'Being built', developmentStatus: 'WORK_STARTED' })
        .expect(201);
      // On hold or under renovation, visitors must be told why.
      await request(server)
        .post('/api/v1/admin/temples')
        .set(as(admin))
        .send({ name: 'Paused', developmentStatus: 'ON_HOLD' })
        .expect(422);
      const paused = await createTemple({
        name: 'Paused',
        developmentStatus: 'ON_HOLD',
        statusDescription: 'Waiting for the monsoon to end',
        statusEffectiveDate: yesterday,
      });
      const pausedPage = await request(server)
        .get(`/api/v1/temples/${paused.slug}`)
        .expect(200);
      expect(pausedPage.body.data).toMatchObject({
        developmentStatus: 'ON_HOLD',
        statusDescription: 'Waiting for the monsoon to end',
        statusEffectiveDate: yesterday,
        statusExpectedDate: null,
      });
      for (const old of [
        'PLANNED',
        'LAND_ACQUISITION',
        'UNDER_CONSTRUCTION',
        'CANCELLED',
      ]) {
        await request(server)
          .post('/api/v1/admin/temples')
          .set(as(admin))
          .send({ name: 'Old status', developmentStatus: old })
          .expect(400);
      }
      await request(server)
        .post('/api/v1/admin/temples')
        .set(as(admin))
        .send({ name: 'Closed', operationalStatus: 'TEMPORARILY_CLOSED' })
        .expect(422);
      await request(server)
        .post('/api/v1/admin/temples')
        .set(as(admin))
        .send({ name: 'Half location', latitude: 10 })
        .expect(422);
    });

    it('updates the basic record; the statuses cannot be changed there', async () => {
      const { id } = await createTemple();
      const res = await request(server)
        .patch(`/api/v1/admin/temples/${id}`)
        .set(as(admin))
        .send({ city: 'Ayodhya', shortDescription: 'A temple for the village' })
        .expect(200);
      expect(res.body.data).toMatchObject({
        city: 'Ayodhya',
        shortDescription: 'A temple for the village',
      });
      await request(server)
        .patch(`/api/v1/admin/temples/${id}`)
        .set(as(admin))
        .send({ developmentStatus: 'COMPLETED' })
        .expect(400);
      await request(server)
        .patch(`/api/v1/admin/temples/${id}`)
        .set(as(manager))
        .send({ city: 'Elsewhere' })
        .expect(403);
    });

    it('keeps the development plan on the temple, with its own permission and an active manager', async () => {
      const { id, slug } = await createTemple();
      const plan = {
        vision: 'A place of worship and service',
        mission: 'Build with traditional methods',
        purpose: 'Serve the community',
        objectives: 'Temple\nGaushala',
        developmentPlan: 'Garbhagriha, mandapa and a gaushala, in stone.',
        plannedStartDate: '2027-01-01',
        expectedCompletionDate: '2029-12-31',
        internalNotes: 'Talk to the panchayat first',
      };
      await request(server)
        .patch(`/api/v1/admin/temples/${id}/development-plan`)
        .set(as(manager))
        .send(plan)
        .expect(403);
      const res = await request(server)
        .patch(`/api/v1/admin/temples/${id}/development-plan`)
        .set(as(admin))
        .send(plan)
        .expect(200);
      expect(res.body.data).toMatchObject(plan);
      await request(server)
        .patch(`/api/v1/admin/temples/${id}/development-plan`)
        .set(as(admin))
        .send({ expectedCompletionDate: '2026-01-01' })
        .expect(422);
      await request(server)
        .patch(`/api/v1/admin/temples/${id}/development-plan`)
        .set(as(admin))
        .send({ developmentManagerId: editor.id })
        .expect(422);
      const managed = await request(server)
        .patch(`/api/v1/admin/temples/${id}/development-plan`)
        .set(as(admin))
        .send({ developmentManagerId: manager.id })
        .expect(200);
      expect(managed.body.data.developmentManager).toMatchObject({
        id: manager.id,
      });

      const page = await request(server)
        .get(`/api/v1/temples/${slug}`)
        .expect(200);
      expect(page.body.data).toMatchObject({
        vision: plan.vision,
        developmentPlan: plan.developmentPlan,
        plannedStartDate: plan.plannedStartDate,
      });
      const text = JSON.stringify(page.body.data);
      expect(text).not.toMatch(
        /panchayat|internalNotes|developmentManager|approvedBudget/,
      );
      expect(await auditActions(id)).toContain('temple.plan_updated');
    });
  });

  describe('two independent statuses', () => {
    it('changes the development stage and the visitor availability separately, each with its own permission', async () => {
      const { id, slug } = await createTemple();
      await developmentStatus(id, { status: 'WORK_STARTED' }, editor).expect(
        403,
      );
      await developmentStatus(id, { status: 'WORK_STARTED' }).expect(200);
      await developmentStatus(id, { status: 'WORK_STARTED' }).expect(409);
      await visitorStatus(id, { status: 'OPEN' }, manager).expect(403);

      // Building can be completed while the temple stays closed to visitors.
      await developmentStatus(id, {
        status: 'COMPLETED',
        effectiveDate: tomorrow,
      }).expect(422);
      const done = await developmentStatus(id, {
        status: 'COMPLETED',
        effectiveDate: yesterday,
        description: 'Pran pratishtha done',
      }).expect(200);
      expect(done.body.data).toMatchObject({
        developmentStatus: 'COMPLETED',
        operationalStatus: 'NOT_OPEN',
        actualCompletionDate: yesterday,
      });

      const opened = await visitorStatus(id, { status: 'OPEN' }).expect(200);
      expect(opened.body.data).toMatchObject({
        developmentStatus: 'COMPLETED',
        operationalStatus: 'OPEN',
      });

      // A renovation keeps the temple open, unless it is closed for it.
      await developmentStatus(id, {
        status: 'UNDER_RENOVATION',
        description: 'The flooring is being replaced',
        effectiveDate: yesterday,
      }).expect(200);
      await visitorStatus(id, { status: 'TEMPORARILY_CLOSED' }).expect(422);
      await visitorStatus(id, {
        status: 'PERMANENTLY_CLOSED',
        closureReason: 'x',
        expectedReopeningDate: tomorrow,
      }).expect(422);
      const closed = await visitorStatus(id, {
        status: 'TEMPORARILY_CLOSED',
        closureReason: 'Roof repairs after the monsoon',
        expectedReopeningDate: tomorrow,
      }).expect(200);
      expect(closed.body.data).toMatchObject({
        developmentStatus: 'UNDER_RENOVATION',
        operationalStatus: 'TEMPORARILY_CLOSED',
        closureReason: 'Roof repairs after the monsoon',
        expectedReopeningDate: tomorrow,
        closedSince: expect.any(String),
      });
      const page = await request(server)
        .get(`/api/v1/temples/${slug}`)
        .expect(200);
      expect(page.body.data).toMatchObject({
        operationalStatus: 'TEMPORARILY_CLOSED',
        closureReason: 'Roof repairs after the monsoon',
        expectedReopeningDate: tomorrow,
        developmentStatus: 'UNDER_RENOVATION',
      });

      const reopened = await visitorStatus(id, { status: 'OPEN' }).expect(200);
      expect(reopened.body.data).toMatchObject({
        closureReason: null,
        closedSince: null,
        expectedReopeningDate: null,
      });
      await visitorStatus(id, { status: 'OPEN', closureReason: 'x' }).expect(
        422,
      );
      expect(await auditActions(id)).toEqual(
        expect.arrayContaining([
          'temple.development_status_changed',
          'temple.visitor_status_changed',
        ]),
      );
    });

    it('needs a public reason and date for ON_HOLD and UNDER_RENOVATION, and shows it to visitors', async () => {
      const { id, slug } = await createTemple();
      const page = async () =>
        (await request(server).get(`/api/v1/temples/${slug}`).expect(200)).body
          .data as Record<string, unknown>;
      for (const status of ['ON_HOLD', 'UNDER_RENOVATION']) {
        await developmentStatus(id, { status }).expect(422);
        await developmentStatus(id, { status, description: 'x' }).expect(422);
        await developmentStatus(id, {
          status,
          effectiveDate: yesterday,
        }).expect(422);
        await developmentStatus(id, {
          status,
          description: 'x',
          effectiveDate: tomorrow,
        }).expect(422);
      }
      await developmentStatus(id, {
        status: 'ON_HOLD',
        description: 'Work paused because of the weather',
        effectiveDate: yesterday,
        expectedDate: tomorrow,
      }).expect(200);
      expect(await page()).toMatchObject({
        developmentStatus: 'ON_HOLD',
        statusDescription: 'Work paused because of the weather',
        statusEffectiveDate: yesterday,
        statusExpectedDate: tomorrow,
        operationalStatus: 'NOT_OPEN',
      });

      // The explanation can be corrected, and is replaced with the status.
      await developmentStatus(id, {
        status: 'ON_HOLD',
        description: 'Work paused until the rains end',
        effectiveDate: yesterday,
      }).expect(200);
      expect(await page()).toMatchObject({
        statusDescription: 'Work paused until the rains end',
        statusExpectedDate: null,
      });
      await developmentStatus(id, { status: 'WORK_STARTED' }).expect(200);
      expect(await page()).toMatchObject({
        developmentStatus: 'WORK_STARTED',
        statusDescription: null,
      });

      // Earlier statuses and reasons stay on record, internally.
      const rows = await testApp.sequelize.query<{ changes: object }>(
        `SELECT changes FROM audit_logs WHERE entity_id = :id AND action = 'temple.development_status_changed'`,
        { replacements: { id }, type: QueryTypes.SELECT },
      );
      expect(JSON.stringify(rows)).toContain(
        'Work paused because of the weather',
      );
      expect(JSON.stringify(await page())).not.toContain('weather');
    });

    it('allows any status after any other without touching the visitor status', async () => {
      const { id } = await createTemple();
      const reason = { description: 'Why', effectiveDate: yesterday };
      for (const status of [
        'COMPLETED',
        'ON_HOLD',
        'WORK_STARTED',
        'UNDER_RENOVATION',
        'LAND_PURCHASED',
        'WORK_STARTED',
      ]) {
        const res = await developmentStatus(id, {
          status,
          ...(['ON_HOLD', 'UNDER_RENOVATION'].includes(status) ? reason : {}),
        }).expect(200);
        expect(res.body.data).toMatchObject({
          developmentStatus: status,
          operationalStatus: 'NOT_OPEN',
          actualCompletionDate: null,
        });
      }
      // The completion date can be added afterwards.
      await developmentStatus(id, { status: 'COMPLETED' }).expect(200);
      const dated = await developmentStatus(id, {
        status: 'COMPLETED',
        effectiveDate: yesterday,
      }).expect(200);
      expect(dated.body.data.actualCompletionDate).toBe(yesterday);
      await developmentStatus(id, { status: 'UNDER_CONSTRUCTION' }).expect(400);
    });

    it('filters the public listing by view and by status', async () => {
      const planned = await createTemple({ name: 'Planned Mandir' });
      const paused = await createTemple({ name: 'Paused Mandir' });
      await developmentStatus(paused.id, {
        status: 'ON_HOLD',
        description: 'Paused',
        effectiveDate: yesterday,
      }).expect(200);
      const built = await createTemple({ name: 'Built Mandir' });
      await developmentStatus(built.id, {
        status: 'COMPLETED',
        effectiveDate: yesterday,
      }).expect(200);
      const open = await createTemple({
        name: 'Open Mandir',
        developmentStatus: 'COMPLETED',
        operationalStatus: 'OPEN',
      });
      const closed = await createTemple({
        name: 'Closed Mandir',
        developmentStatus: 'UNDER_RENOVATION',
        statusDescription: 'Repairs',
        statusEffectiveDate: yesterday,
        operationalStatus: 'TEMPORARILY_CLOSED',
        closureReason: 'Repairs',
      });
      const slugs = async (query: string) =>
        (
          await request(server).get(`/api/v1/temples?${query}`).expect(200)
        ).body.data
          .map((t: { slug: string }) => t.slug)
          .sort();
      expect(await slugs('view=under-development')).toEqual(
        [planned.slug, paused.slug, closed.slug].sort(),
      );
      expect(await slugs('view=completed')).toEqual(
        [built.slug, open.slug].sort(),
      );
      expect(await slugs('view=open')).toEqual([open.slug]);
      expect(await slugs('view=temporarily-closed')).toEqual([closed.slug]);
      expect(await slugs('')).toHaveLength(5);
      expect(await slugs('developmentStatus=ON_HOLD')).toEqual([paused.slug]);
      expect(await slugs('view=completed&operationalStatus=NOT_OPEN')).toEqual([
        built.slug,
      ]);
      expect(await slugs('view=open&developmentStatus=LAND_PURCHASED')).toEqual(
        [],
      );
      // The old ?phase= still works.
      expect(await slugs('phase=upcoming')).toEqual(
        await slugs('view=under-development'),
      );
      expect(await slugs('phase=completed')).toEqual(
        await slugs('view=completed'),
      );
      await request(server).get('/api/v1/temples?view=soon').expect(400);
      await request(server).get('/api/v1/temples?status=ACTIVE').expect(400);

      const home = await request(server)
        .get('/api/v1/home/summary')
        .expect(200);
      expect(home.body.data.temples).toEqual({
        completed: 2,
        ongoing: 3,
        open: 1,
        temporarilyClosed: 1,
      });
      expect(home.body.data.development).toEqual({
        completed: 2,
        ongoing: 1,
        upcoming: 1,
        onHold: 1,
      });
      expect(
        (home.body.data.completedTemples as Array<{ slug: string }>)
          .map((t) => t.slug)
          .sort(),
      ).toEqual([built.slug, open.slug].sort());
      expect(home.body.data).not.toHaveProperty('completedProjects');
    });
  });

  describe('internal land records', () => {
    it('keeps old records in the database but returns them from no endpoint', async () => {
      const { id, slug } = await createTemple();
      const parcelId = await oldParcel(id);
      const deed = await upload('pdf');
      const landPhoto = await upload('image');
      await testApp.sequelize.query(
        `INSERT INTO temple_media (temple_id, media_id, media_type, land_parcel_id, is_public)
         VALUES (:id, :deed, 'DOCUMENT', :parcelId, true), (:id, :landPhoto, 'LAND', NULL, true),
                (:id, :deed, 'DOCUMENT', NULL, true)`,
        { replacements: { id, deed, landPhoto, parcelId } },
      );
      await testApp.sequelize.query(
        `INSERT INTO audit_logs (action, entity_type, entity_id, changes)
         VALUES ('temple.land_parcel_added', 'Temple', :id, '{"surveyNumber": "SURVEY-77"}')`,
        { replacements: { id } },
      );

      for (const method of ['get', 'post'] as const) {
        await request(server)
          [method](`/api/v1/admin/temples/${id}/land-parcels`)
          .set(as(admin))
          .expect(404);
      }
      const page = await request(server)
        .get(`/api/v1/temples/${slug}`)
        .expect(200);
      const media = await request(server)
        .get(`/api/v1/admin/temples/${id}/media`)
        .set(as(admin))
        .expect(200);
      const record = await request(server)
        .get(`/api/v1/admin/temples/${id}`)
        .set(as(admin))
        .expect(200);
      // Documents and land photos of earlier versions are in no gallery.
      expect(page.body.data.gallery).toEqual([]);
      expect(media.body.data).toEqual([]);
      const text = JSON.stringify([
        page.body.data,
        media.body.data,
        record.body.data,
      ]);
      expect(text).not.toMatch(
        /SURVEY-77|Secret Lane|Plot beside|Deed 99|Mr Private|landParcel|surveyNumber|legalVerif|ownershipStatus/,
      );
      expect(text).not.toContain(deed);
      const [{ count }] = await testApp.sequelize.query<{ count: string }>(
        'SELECT count(*) FROM land_parcels WHERE temple_id = :id',
        { replacements: { id }, type: QueryTypes.SELECT },
      );
      expect(Number(count)).toBe(1);
    });

    it('accepts no land updates or parcel links', async () => {
      const { id } = await createTemple();
      const image = await upload('image');
      await request(server)
        .post(`/api/v1/admin/temples/${id}/media`)
        .set(as(admin))
        .send({ mediaId: image, landParcelId: image })
        .expect(400);
      await request(server)
        .post(`/api/v1/admin/temples/${id}/updates`)
        .set(as(manager))
        .send({
          title: 'x',
          description: 'y',
          updateDate: yesterday,
          category: 'LAND_UPDATE',
        })
        .expect(400);
    });
  });

  describe('milestones and progress updates', () => {
    it('keeps several milestones per temple, reorders them and shows only public ones', async () => {
      const { id, slug } = await createTemple();
      const make = async (name: string, extra: Record<string, unknown> = {}) =>
        (
          await request(server)
            .post(`/api/v1/admin/temples/${id}/milestones`)
            .set(as(manager))
            .send({ name, ...extra })
            .expect(201)
        ).body.data as { id: string; createdBy: string };
      const a = await make('Temple design completed', {
        completionPercentage: 100,
        status: 'COMPLETED',
        actualDate: yesterday,
        description: 'Drawings approved',
      });
      const b = await make('Foundation', {
        completionPercentage: 40,
        status: 'IN_PROGRESS',
        plannedDate: '2027-03-01',
      });
      const hidden = await make('Internal review', { isPublic: false });
      expect(a.createdBy).toBe(manager.id);
      await request(server)
        .post(`/api/v1/admin/temples/${id}/milestones`)
        .set(as(manager))
        .send({ name: 'Done without date', status: 'COMPLETED' })
        .expect(422);
      await request(server)
        .put(`/api/v1/admin/temples/${id}/milestones/order`)
        .set(as(manager))
        .send({ milestoneIds: [b.id, a.id] })
        .expect(422);
      await request(server)
        .put(`/api/v1/admin/temples/${id}/milestones/order`)
        .set(as(manager))
        .send({ milestoneIds: [b.id, hidden.id, a.id] })
        .expect(200);
      await request(server)
        .patch(`/api/v1/admin/temples/${id}/milestones/${b.id}`)
        .set(as(manager))
        .send({ completionPercentage: 60 })
        .expect(200);

      const page = await request(server)
        .get(`/api/v1/temples/${slug}`)
        .expect(200);
      expect(page.body.data.milestones).toEqual([
        expect.objectContaining({
          id: b.id,
          status: 'IN_PROGRESS',
          completionPercentage: 60,
        }),
        expect.objectContaining({ id: a.id, status: 'COMPLETED' }),
      ]);
      expect(page.body.data.milestones[0]).not.toHaveProperty('createdBy');
      expect(JSON.stringify(page.body.data)).not.toContain('Internal review');
      expect(await auditActions(id)).toEqual(
        expect.arrayContaining([
          'temple.milestone_added',
          'temple.milestones_reordered',
          'temple.milestone_updated',
        ]),
      );
    });

    it('shows an update as soon as it is created, with its photos, about a milestone of the same temple', async () => {
      const { id, slug } = await createTemple();
      const other = await createTemple({ name: 'Other temple' });
      const milestone = (
        await request(server)
          .post(`/api/v1/admin/temples/${id}/milestones`)
          .set(as(manager))
          .send({ name: 'Foundation' })
          .expect(201)
      ).body.data.id as string;
      const foreign = (
        await request(server)
          .post(`/api/v1/admin/temples/${other.id}/milestones`)
          .set(as(manager))
          .send({ name: 'Elsewhere' })
          .expect(201)
      ).body.data.id as string;
      await request(server)
        .post(`/api/v1/admin/temples/${id}/updates`)
        .set(as(manager))
        .send({
          title: 'x',
          description: 'y',
          updateDate: yesterday,
          milestoneId: foreign,
        })
        .expect(422);
      const update = await request(server)
        .post(`/api/v1/admin/temples/${id}/updates`)
        .set(as(manager))
        .send({
          title: 'Foundation poured',
          description: 'Done',
          updateDate: yesterday,
          category: 'CONSTRUCTION_UPDATE',
          milestoneId: milestone,
          progressPercentage: 15,
        })
        .expect(201);
      const updateId = update.body.data.id as string;
      const media = await request(server)
        .put(`/api/v1/admin/temples/${id}/updates/${updateId}/media`)
        .set(as(manager))
        .send({
          items: [{ mediaId: await upload('image'), caption: 'The pit' }],
        })
        .expect(200);
      expect(
        (media.body.data.media as Array<{ kind: string }>).map((m) => m.kind),
      ).toEqual(['IMAGE']);
      await request(server)
        .put(`/api/v1/admin/temples/${id}/updates/${updateId}/media`)
        .set(as(manager))
        .send({ items: [{ mediaId: await upload('pdf') }] })
        .expect(422);

      for (const action of ['publish', 'unpublish', 'archive'])
        await request(server)
          .post(`/api/v1/admin/temples/${id}/updates/${updateId}/${action}`)
          .set(as(manager))
          .expect(404);

      const filtered = await request(server)
        .get(`/api/v1/temples/${slug}/updates?category=CONSTRUCTION_UPDATE`)
        .expect(200);
      expect(filtered.body.data).toEqual([
        expect.objectContaining({
          category: 'CONSTRUCTION_UPDATE',
          milestone: { id: milestone, name: 'Foundation' },
        }),
      ]);
      expect(filtered.body.data[0]).not.toHaveProperty('createdBy');
      const page = await request(server)
        .get(`/api/v1/temples/${slug}`)
        .expect(200);
      expect(page.body.data.recentUpdates).toHaveLength(1);
      expect(page.body.data.progressPercentage).toBe(15);
      expect(await auditActions(id)).toEqual(
        expect.arrayContaining([
          'temple.update_created',
          'temple.update_media_changed',
        ]),
      );

      await request(server)
        .delete(`/api/v1/admin/temples/${id}/updates/${updateId}`)
        .set(as(manager))
        .expect(200);
      const after = await request(server)
        .get(`/api/v1/temples/${slug}/updates`)
        .expect(200);
      expect(after.body.data).toEqual([]);
    });
  });

  describe('budget and expenses', () => {
    it('keeps the budget and every expense internal, with exact totals', async () => {
      const { id, slug } = await createTemple();
      const setBudget = (body: Record<string, unknown>, who = accountant) =>
        request(server)
          .put(`/api/v1/admin/temples/${id}/budget`)
          .set(as(who))
          .send(body);
      const summary = async () =>
        (
          await request(server)
            .get(`/api/v1/admin/temples/${id}/financial-summary`)
            .set(as(manager))
            .expect(200)
        ).body.data as Record<string, unknown>;
      const publicMoney = async () =>
        (await request(server).get(`/api/v1/temples/${slug}`).expect(200)).body
          .data.financialSummary as Record<string, unknown> | null;

      expect(await summary()).toMatchObject({
        assignedBudget: null,
        totalExpenses: '0.00',
        remainingBudget: null,
      });
      await setBudget({}, manager).expect(403);
      await setBudget({ budgetAssignedOn: yesterday }).expect(422);
      await setBudget({
        assignedBudget: '1.00',
        budgetAssignedOn: tomorrow,
      }).expect(422);
      await setBudget({ assignedBudget: '10.123' }).expect(400);
      await setBudget({
        assignedBudget: '1.00',
        remainingBudgetPublic: true,
      }).expect(422);
      for (const old of ['estimatedBudget', 'approvedBudget'])
        await setBudget({ [old]: '5.00' }).expect(400);
      const set = await setBudget({
        assignedBudget: 900,
        budgetDescription: 'Phase 1',
        budgetAssignedOn: yesterday,
      }).expect(200);
      expect(set.body.data).toMatchObject({
        assignedBudget: '900.00',
        budgetDescription: 'Phase 1',
        budgetAssignedOn: yesterday,
        budgetCurrency: 'INR',
      });

      await expense(id, '100.10', true);
      await expense(id, '200.20');
      const mistake = await expense(id, '50.00', true);
      await request(server)
        .delete(`/api/v1/admin/expenses/${mistake}`)
        .set(as(superAdmin))
        .expect(200);
      expect(await summary()).toMatchObject({
        assignedBudget: '900.00',
        totalExpenses: '300.30',
        expenseCount: 2,
        remainingBudget: '599.70',
        percentageSpent: '33.37',
      });
      // One expense is marked public, yet nothing is shown until switched on.
      expect(await publicMoney()).toBeNull();

      const budget = {
        assignedBudget: '900.00',
        budgetDescription: 'Phase 1',
        budgetAssignedOn: yesterday,
      };
      await setBudget({ ...budget, budgetPublic: true }).expect(200);
      expect(await publicMoney()).toEqual({
        currency: 'INR',
        assignedBudget: '900.00',
        budgetDescription: 'Phase 1',
        budgetAssignedOn: yesterday,
        remainingBudget: null,
        expenses: [],
        expenseCount: 0,
        expenseTotal: null,
      });
      await setBudget({ ...budget, expensesPublic: true }).expect(200);
      expect(await publicMoney()).toMatchObject({
        assignedBudget: null,
        budgetDescription: null,
        remainingBudget: null,
        expenses: [
          {
            id: expect.any(String),
            expenseDate: yesterday,
            title: 'Foundation stone work',
            categoryName: expect.any(String),
            amount: '100.10',
          },
        ],
        expenseCount: 1,
        expenseTotal: '100.10',
      });
      await setBudget({
        ...budget,
        budgetPublic: true,
        remainingBudgetPublic: true,
      }).expect(200);
      expect(await publicMoney()).toMatchObject({
        assignedBudget: '900.00',
        remainingBudget: '599.70',
        expenses: [],
      });
      expect(await auditActions(id)).toContain('temple.budget_changed');
    });

    it('never changes a budget from donations', async () => {
      const { id } = await createTemple();
      const donation = await request(server)
        .post('/api/v1/admin/donations/offline')
        .set(as(accountant))
        .send({ amount: '5000.00', paymentMethod: 'CASH' })
        .expect(201);
      await request(server)
        .post(
          `/api/v1/admin/donations/${donation.body.data.id as string}/confirm`,
        )
        .set(as(accountant))
        .send({})
        .expect(200);
      const res = await request(server)
        .get(`/api/v1/admin/temples/${id}/financial-summary`)
        .set(as(admin))
        .expect(200);
      expect(res.body.data).toMatchObject({
        assignedBudget: null,
        totalExpenses: '0.00',
      });
    });
  });

  describe('permissions and former projects', () => {
    it('never serves the old project endpoints, and checks every write on the server', async () => {
      const { id } = await createTemple();
      await request(server).get('/api/v1/projects').expect(404);
      await request(server)
        .get('/api/v1/admin/projects')
        .set(as(admin))
        .expect(404);
      await request(server)
        .post(`/api/v1/admin/temples/${id}/status`)
        .expect(404);
      // The audit log stays internal: there is no history screen or endpoint.
      await request(server)
        .get(`/api/v1/admin/temples/${id}/history`)
        .set(as(admin))
        .expect(404);
      await request(server)
        .post(`/api/v1/admin/temples/${id}/development-status`)
        .send({ status: 'ON_HOLD' })
        .expect(401);
      await request(server)
        .post(`/api/v1/admin/temples/${id}/milestones`)
        .set(as(accountant))
        .send({ name: 'x' })
        .expect(403);
      await request(server)
        .post(`/api/v1/admin/temples/${id}/updates`)
        .set(as(editor))
        .send({ title: 'x', description: 'y', updateDate: yesterday })
        .expect(403);
      await request(server)
        .delete(`/api/v1/admin/temples/${id}`)
        .set(as(admin))
        .expect(403);
      await request(server)
        .post(`/api/v1/admin/temples/${id}/milestones`)
        .set(as(manager))
        .send({ name: 'Foundation' })
        .expect(201);
      await request(server)
        .delete(`/api/v1/admin/temples/${id}`)
        .set(as(superAdmin))
        .expect(409);
    });

    it('attaches a former project to its temple and redirects its old link', async () => {
      const temple = await createTemple({ name: 'Hanuman Garhi' });
      const sequelize = testApp.sequelize;
      const [[project]] = (await sequelize.query(
        `INSERT INTO projects (name, slug, project_type, status, publication_status, published_at, vision,
                               estimated_budget, budget_currency)
         VALUES ('Roof renovation', 'roof-renovation', 'TEMPLE_RENOVATION', 'CONSTRUCTION', 'PUBLISHED', now(),
                 'A safe roof', 5000, 'INR')
         RETURNING id`,
      )) as unknown as [[{ id: string }]];
      await sequelize.query(
        `INSERT INTO temple_milestones (legacy_project_id, name, status, actual_date, display_order, is_public)
         VALUES (:id, 'Old roof removed', 'COMPLETED', '2026-01-10', 0, true)`,
        { replacements: { id: project.id } },
      );

      const waiting = await request(server)
        .get('/api/v1/admin/legacy-projects?merged=false')
        .set(as(manager))
        .expect(200);
      expect(waiting.body.data).toEqual([
        expect.objectContaining({ slug: 'roof-renovation', templeId: null }),
      ]);
      await request(server)
        .get('/api/v1/legacy-projects/roof-renovation')
        .expect(404);
      await request(server)
        .post(`/api/v1/admin/legacy-projects/${project.id}/attach`)
        .set(as(manager))
        .send({ templeId: temple.id })
        .expect(403);
      const attached = await request(server)
        .post(`/api/v1/admin/legacy-projects/${project.id}/attach`)
        .set(as(admin))
        .send({ templeId: temple.id, note: 'Same temple' })
        .expect(200);
      expect(attached.body.data).toMatchObject({
        templeId: temple.id,
        mergedIntoTempleAt: expect.any(String),
      });
      await request(server)
        .post(`/api/v1/admin/legacy-projects/${project.id}/attach`)
        .set(as(admin))
        .send({ templeId: temple.id })
        .expect(409);

      const page = await request(server)
        .get(`/api/v1/temples/${temple.slug}`)
        .expect(200);
      expect(page.body.data).toMatchObject({
        vision: 'A safe roof',
        milestones: [expect.objectContaining({ name: 'Old roof removed' })],
      });
      const redirect = await request(server)
        .get('/api/v1/legacy-projects/roof-renovation')
        .expect(200);
      expect(redirect.body.data).toEqual({
        projectSlug: 'roof-renovation',
        templeSlug: temple.slug,
      });
      expect(await auditActions(temple.id)).toContain(
        'temple.legacy_project_merged',
      );
    });

    it('accepts a complaint naming a public temple by slug', async () => {
      const temple = await createTemple({ name: 'Complaint Temple' });
      await request(server)
        .post('/api/v1/complaints')
        .send({
          complainantName: 'Sita Sharma',
          email: 'sita@example.test',
          category: 'CLEANLINESS',
          subject: 'Washrooms',
          description: 'The washrooms near the north gate were not cleaned.',
          templeSlug: temple.slug,
        })
        .expect(201);
      const [row] = await testApp.sequelize.query<{ temple_id: string | null }>(
        'SELECT temple_id FROM complaints LIMIT 1',
        { type: QueryTypes.SELECT },
      );
      expect(row.temple_id).toBe(temple.id);
    });
  });
});
