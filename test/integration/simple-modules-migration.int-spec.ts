import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

import { QueryTypes } from 'sequelize';

import { createTestApp, truncateAll, type TestApp } from '../utils/test-app';

/** Newest first: the order they are undone in. */
const MIGRATIONS = [
  '20261217000023-one-events-module-without-drafts.js',
  '20261217000022-simple-donations.js',
  '20261217000021-simple-expenses.js',
  '20261217000020-temple-status-gallery-and-budget.js',
];
/** Each Sequelize CLI run starts a fresh Node process: allow for it. */
const CLI_TIMEOUT_MS = 300_000;

/** Runs the Sequelize CLI against the test database (NODE_ENV=test, *_test only). */
function cli(...args: string[]): void {
  execFileSync(
    process.execPath,
    [
      join(
        __dirname,
        '..',
        '..',
        'node_modules',
        'sequelize-cli',
        'lib',
        'sequelize',
      ),
      ...args,
    ],
    {
      env: { ...process.env, NODE_ENV: 'test' },
      stdio: ['ignore', 'ignore', 'inherit'],
    },
  );
}

const undoAll = (): void => {
  for (const name of MIGRATIONS) cli('db:migrate:undo', '--name', name);
};

/**
 * Records made before expenses lost their approval, donations their donor and
 * receipt records, the gallery its types, and events, articles and updates
 * their drafts: nothing is lost, nothing unfinished becomes public, and `down`
 * restores what was there.
 */
describe('Migrations: simple temples, expenses, donations and events', () => {
  let testApp: TestApp;

  const rows = <T extends object>(sql: string): Promise<T[]> =>
    testApp.sequelize.query<T>(sql, { type: QueryTypes.SELECT });
  const pairs = async (sql: string): Promise<Record<string, unknown>> =>
    Object.fromEntries(
      (await rows<{ k: string; v: unknown }>(sql)).map((r) => [r.k, r.v]),
    );

  const expenseStatuses = () =>
    pairs('SELECT title AS k, status AS v FROM expenses');
  const mediaTypes = () =>
    pairs('SELECT caption AS k, media_type AS v FROM temple_media');
  const eventStates = () =>
    pairs(
      `SELECT title AS k, entry_type || ' ' || status AS v FROM events WHERE title NOT LIKE 'News%'`,
    );
  const articleStates = () =>
    pairs('SELECT title AS k, status AS v FROM articles');

  const OLD_EXPENSES = {
    Drafted: 'DRAFT',
    Submitted: 'SUBMITTED',
    Approved: 'APPROVED',
    Rejected: 'REJECTED',
    Voided: 'VOIDED',
  };
  const OLD_MEDIA = {
    gallery: 'GALLERY',
    'gallery again as progress': 'PROGRESS',
    before: 'BEFORE',
    land: 'LAND',
    'private milestone': 'PROGRESS',
    document: 'DOCUMENT',
  };
  const OLD_EVENTS = {
    Unfinished: 'FREE_ENTRY DRAFT',
    Mela: 'FREE_ENTRY PUBLISHED',
    Katha: 'FREE_ENTRY REGISTRATION_OPEN',
    Shivir: 'PAID_REGISTRATION REGISTRATION_OPEN',
  };
  const OLD_ARTICLES = {
    'News public': 'PUBLISHED',
    'News clash': 'PUBLISHED',
    'News draft': 'DRAFT',
    'Story public': 'PUBLISHED',
    'Story draft': 'DRAFT',
  };

  beforeAll(async () => {
    testApp = await createTestApp();
    await truncateAll(testApp.sequelize);
    undoAll();
    const run = (sql: string) => testApp.sequelize.query(sql);

    await run(`
      INSERT INTO users (id, email, password_hash, first_name) VALUES
        (gen_random_uuid(), 'maker@example.test', 'x', 'Maker'), (gen_random_uuid(), 'checker@example.test', 'x', 'Checker');
      INSERT INTO temples (name, slug, development_status, operational_status, publication_status, published_at,
                           estimated_budget, approved_budget, budget_currency, budget_public)
        VALUES ('Ram Mandir', 'ram-mandir', 'ON_HOLD', 'OPEN', 'PUBLISHED', now(), 5000, 4000, 'INR', true),
               ('Old draft', 'old-draft', 'LAND_PURCHASED', 'NOT_OPEN', 'DRAFT', NULL, NULL, NULL, NULL, false);
      INSERT INTO temple_policies (temple_id, title, description, policy_category, status)
        SELECT id, 'Unfinished rule', 'x', 'OTHER', 'DRAFT' FROM temples WHERE slug = 'ram-mandir';
      INSERT INTO temple_milestones (temple_id, name, status, is_public)
        SELECT id, 'Internal', 'PENDING', false FROM temples WHERE slug = 'ram-mandir';
      INSERT INTO temple_updates (temple_id, title, description, update_date, publication_status, published_at)
        SELECT id, 'Public update', 'x', DATE '2026-01-01', 'PUBLISHED', now() FROM temples WHERE slug = 'ram-mandir'
        UNION ALL
        SELECT id, 'Draft update', 'x', DATE '2026-01-01', 'DRAFT', NULL FROM temples WHERE slug = 'ram-mandir';
    `);

    // --- gallery: the same file in the gallery and as a progress photo, and others
    for (const key of ['a', 'b', 'c', 'd', 'e'])
      await run(
        `INSERT INTO media (id, storage_key, original_filename, content_type, size_bytes, kind, visibility)
         VALUES (gen_random_uuid(), '${key}', '${key}', 'image/png', 1, '${key === 'e' ? 'DOCUMENT' : 'IMAGE'}', 'PUBLIC')`,
      );
    await run(`
      INSERT INTO temple_media (temple_id, media_id, media_type, caption, display_order, is_public, milestone_id)
      SELECT t.id, m.id, v.type, v.caption, v.position, true,
             CASE WHEN v.caption = 'private milestone' THEN s.id END
        FROM (VALUES ('a', 'GALLERY', 'gallery', 3), ('a', 'PROGRESS', 'gallery again as progress', 0),
                     ('b', 'BEFORE', 'before', 0), ('c', 'LAND', 'land', 1),
                     ('d', 'PROGRESS', 'private milestone', 2), ('e', 'DOCUMENT', 'document', 0))
             AS v (key, type, caption, position)
        JOIN media m ON m.storage_key = v.key
        JOIN temples t ON t.slug = 'ram-mandir'
        JOIN temple_milestones s ON s.temple_id = t.id;
    `);

    // --- expenses in every status; the approved one is public
    await run(`
      INSERT INTO expenses (expense_number, expense_category_id, temple_id, title, amount, currency, expense_date,
                            payment_method, vendor_name, status, created_by, approved_by, approved_at,
                            rejection_reason, voided_by, voided_at, void_reason, is_public)
      SELECT 'EXP-' || v.title, c.id, t.id, v.title, v.amount, 'INR', '2026-01-01', 'CASH', 'Kept Vendor', v.status,
             maker.id,
             CASE WHEN v.status = 'APPROVED' THEN checker.id END, CASE WHEN v.status = 'APPROVED' THEN now() END,
             CASE WHEN v.status = 'REJECTED' THEN 'Wrong bill' END,
             CASE WHEN v.status = 'VOIDED' THEN maker.id END, CASE WHEN v.status = 'VOIDED' THEN now() END,
             CASE WHEN v.status = 'VOIDED' THEN 'Typed twice' END, v.status = 'APPROVED'
        FROM (VALUES ('Drafted', 'DRAFT', 1), ('Submitted', 'SUBMITTED', 2), ('Approved', 'APPROVED', 4),
                     ('Rejected', 'REJECTED', 8), ('Voided', 'VOIDED', 16)) AS v (title, status, amount)
        JOIN temples t ON t.slug = 'ram-mandir'
        JOIN users maker ON maker.email = 'maker@example.test'
        JOIN users checker ON checker.email = 'checker@example.test'
        CROSS JOIN LATERAL (SELECT id FROM expense_categories ORDER BY code LIMIT 1) c;
    `);

    // --- a donation with a donor and a receipt, and an anonymous one
    await run(`
      INSERT INTO donors (full_name, email, phone, address)
        VALUES ('Meera Devi', 'meera@example.test', '+91 98765 43210', 'Pune');
      INSERT INTO donations (donation_number, donor_id, amount, currency, status, payment_method, received_at)
        SELECT 'DON-1', id, 501, 'INR', 'SUCCESS', 'CASH', now() FROM donors;
      INSERT INTO donations (donation_number, amount, currency, status, payment_method)
        VALUES ('DON-2', 101, 'INR', 'PENDING', 'CASH');
      INSERT INTO receipts (receipt_number, donation_id, issue_date, amount, currency, donor_name)
        SELECT 'RCT-1', id, '2026-01-01', 501, 'INR', 'Meera Devi' FROM donations WHERE donation_number = 'DON-1';
    `);

    // --- events and articles
    await run(`
      INSERT INTO events (title, slug, event_type, entry_type, registration_required, status, published_at,
                          start_date_time, end_date_time)
      VALUES ('Unfinished', 'unfinished', 'FESTIVAL', 'FREE_ENTRY', false, 'DRAFT', NULL, now(), now() + interval '1 day'),
             ('Mela', 'news-clash', 'FESTIVAL', 'FREE_ENTRY', false, 'PUBLISHED', now(), now(), now() + interval '1 day'),
             ('Katha', 'katha', 'BHAJAN', 'FREE_ENTRY', true, 'REGISTRATION_OPEN', now(), now(), now() + interval '1 day'),
             ('Shivir', 'shivir', 'OTHER', 'PAID_REGISTRATION', true, 'REGISTRATION_OPEN', now(), now(), now() + interval '1 day');
      INSERT INTO articles (title, slug, section, content, excerpt, status, published_at)
      VALUES ('News public', 'news-public', 'NEWS', '<p>Pujan on Monday</p>', 'Soon', 'PUBLISHED', '2026-02-01'),
             ('News clash', 'news-clash', 'NEWS', 'x', NULL, 'PUBLISHED', '2026-02-02'),
             ('News draft', 'news-draft', 'NEWS', 'x', NULL, 'DRAFT', NULL),
             ('Story public', 'story-public', 'INSIGHT', 'x', NULL, 'PUBLISHED', '2026-02-03'),
             ('Story draft', 'story-draft', 'INSIGHT', 'x', NULL, 'DRAFT', NULL);
    `);
    // As in a database whose roles were seeded before this change.
    await run(`
      INSERT INTO permissions (code, description) VALUES ('expenses.approve', 'x') ON CONFLICT DO NOTHING;
      INSERT INTO roles (code, name, is_system) VALUES ('CHECKER', 'Checker', false);
      INSERT INTO role_permissions (role_id, permission_id)
        SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
         WHERE r.code = 'CHECKER' AND p.code = 'expenses.approve';
    `);
    cli('db:migrate');
  }, CLI_TIMEOUT_MS);

  afterAll(async () => {
    await truncateAll(testApp.sequelize);
    await testApp.close();
  });

  it('puts every photo in one gallery, hides land and private ones, and leaves documents alone', async () => {
    expect(await mediaTypes()).toEqual({
      gallery: 'GALLERY',
      'gallery again as progress': 'PROGRESS', // the same file, already in the gallery
      before: 'GALLERY',
      land: 'GALLERY',
      'private milestone': 'GALLERY',
      document: 'DOCUMENT',
    });
    const items = await rows<{ caption: string; is_public: boolean }>(
      `SELECT caption, is_public FROM temple_media WHERE media_type = 'GALLERY' ORDER BY display_order`,
    );
    expect(items.map((i) => i.caption)).toEqual([
      'gallery',
      'before',
      'land',
      'private milestone',
    ]);
    expect(items.map((i) => i.is_public)).toEqual([true, true, false, false]);
  });

  it('keeps budgets and the visibility already chosen; remaining stays private', async () => {
    const [temple] = await rows(
      `SELECT approved_budget::text, estimated_budget::text, budget_public, expenses_public, remaining_budget_public,
              development_status, status_description, operational_status
         FROM temples WHERE slug = 'ram-mandir'`,
    );
    expect(temple).toEqual({
      approved_budget: '4000.00',
      estimated_budget: '5000.00',
      budget_public: true,
      expenses_public: true,
      remaining_budget_public: false,
      development_status: 'ON_HOLD',
      status_description: null,
      operational_status: 'OPEN',
    });
  });

  it('records every expense that was not refused, and keeps the old details', async () => {
    expect(await expenseStatuses()).toEqual({
      Drafted: 'RECORDED',
      Submitted: 'RECORDED',
      Approved: 'RECORDED',
      Rejected: 'VOIDED',
      Voided: 'VOIDED',
    });
    const [kept] = await rows(
      `SELECT count(*) FILTER (WHERE vendor_name = 'Kept Vendor') AS vendors,
              count(*) FILTER (WHERE is_public) AS public,
              max(void_reason) FILTER (WHERE title = 'Rejected') AS reason,
              (SELECT count(*) FROM audit_logs WHERE action = 'expense.workflow_removed') AS audited
         FROM expenses`,
    );
    expect(kept).toEqual({
      vendors: '5',
      public: '1',
      reason: 'Wrong bill',
      audited: '4',
    });
    // The permission is gone; whoever approved can now record.
    expect(
      await rows(
        `SELECT p.code FROM role_permissions rp JOIN roles r ON r.id = rp.role_id
           JOIN permissions p ON p.id = rp.permission_id WHERE r.code = 'CHECKER'`,
      ),
    ).toEqual([{ code: 'expenses.manage' }]);
  });

  it('copies the donor onto the donation, and keeps donors and receipts', async () => {
    expect(
      await rows(
        `SELECT donation_number, donor_name, donor_email, status FROM donations ORDER BY donation_number`,
      ),
    ).toEqual([
      {
        donation_number: 'DON-1',
        donor_name: 'Meera Devi',
        donor_email: 'meera@example.test',
        status: 'SUCCESS',
      },
      {
        donation_number: 'DON-2',
        donor_name: null,
        donor_email: null,
        status: 'PENDING',
      },
    ]);
    expect(
      await rows(
        `SELECT (SELECT phone FROM donors) AS phone, (SELECT receipt_number FROM receipts) AS receipt`,
      ),
    ).toEqual([{ phone: '+91 98765 43210', receipt: 'RCT-1' }]);
  });

  it('turns published news into announcements and never publishes a draft', async () => {
    expect(await eventStates()).toEqual({
      Unfinished: 'FREE CANCELLED',
      Mela: 'FREE PUBLISHED',
      Katha: 'REGISTRATION_REQUIRED REGISTRATION_OPEN',
      Shivir: 'PAID REGISTRATION_OPEN',
    });
    const announcements = await rows<{ title: string; slug: string }>(
      `SELECT title, slug, short_description, description, status, start_date_time, published_at::date::text AS published
         FROM events WHERE kind = 'ANNOUNCEMENT' ORDER BY title DESC`,
    );
    expect(announcements).toEqual([
      {
        title: 'News public',
        slug: 'news-public',
        short_description: 'Soon',
        description: '<p>Pujan on Monday</p>',
        status: 'PUBLISHED',
        start_date_time: null,
        published: '2026-02-01',
      },
      expect.objectContaining({
        title: 'News clash',
        // An event already has this address.
        slug: expect.stringMatching(/^news-clash-[0-9a-f]{8}$/),
      }),
    ]);
    expect(await articleStates()).toEqual({
      'News public': 'ARCHIVED',
      'News clash': 'ARCHIVED',
      'News draft': 'ARCHIVED',
      'Story public': 'PUBLISHED',
      'Story draft': 'ARCHIVED',
    });
    const [others] = await rows(
      `SELECT (SELECT published_at IS NULL FROM events WHERE title = 'Unfinished') AS never_public,
              (SELECT publication_status FROM temple_updates WHERE title = 'Draft update') AS draft_update,
              (SELECT publication_status FROM temple_updates WHERE title = 'Public update') AS public_update,
              (SELECT publication_status FROM temples WHERE slug = 'old-draft') AS draft_temple,
              (SELECT status FROM temple_policies) AS draft_rule,
              (SELECT count(*)::int >= 10 FROM categories) AS categories`,
    );
    expect(others).toEqual({
      never_public: true,
      draft_update: 'ARCHIVED',
      public_update: 'PUBLISHED',
      draft_temple: 'ARCHIVED',
      draft_rule: 'INACTIVE',
      categories: true,
    });
  });

  it(
    'restores the old records when undone, with donations made since',
    async () => {
      await testApp.sequelize.query(`
        INSERT INTO donations (donation_number, donor_email, amount, currency, status, payment_method)
          VALUES ('DON-3', 'new@example.test', 11, 'INR', 'PENDING', 'CASH')`);
      undoAll();
      const restored = {
        expenses: await expenseStatuses(),
        media: await mediaTypes(),
        events: await eventStates(),
        articles: await articleStates(),
        newDonor: await rows(
          `SELECT o.full_name, o.email FROM donations d JOIN donors o ON o.id = d.donor_id WHERE d.donation_number = 'DON-3'`,
        ),
        announcements: await rows(
          `SELECT title FROM events WHERE title LIKE 'News%'`,
        ),
      };
      cli('db:migrate');
      expect(restored).toEqual({
        expenses: OLD_EXPENSES,
        media: OLD_MEDIA,
        // Registration was optional on this free event; the exact type is kept simple.
        events: {
          ...OLD_EVENTS,
          Katha: 'REGISTRATION_REQUIRED REGISTRATION_OPEN',
        },
        articles: OLD_ARTICLES,
        newDonor: [{ full_name: 'Name not given', email: 'new@example.test' }],
        announcements: [],
      });
    },
    CLI_TIMEOUT_MS,
  );
});
