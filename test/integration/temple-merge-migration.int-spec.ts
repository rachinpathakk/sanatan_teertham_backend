import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

import { QueryTypes } from 'sequelize';

import { SystemRole } from '../../src/common/enums/role.enum';
import { createStaff } from '../utils/fixtures';
import { createTestApp, truncateAll, type TestApp } from '../utils/test-app';

const MIGRATION = '20261214000018-unify-temple-management.js';
/** Runs after it and builds on it, so it is undone first. */
const LATER_MIGRATIONS = [
  '20261217000023-one-events-module-without-drafts.js',
  '20261217000022-simple-donations.js',
  '20261217000021-simple-expenses.js',
  '20261217000020-temple-status-gallery-and-budget.js',
  '20261215000019-simplify-temple-development-status.js',
];
/** Each Sequelize CLI run starts a fresh Node process: allow for it. */
const CLI_TIMEOUT_MS = 180_000;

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

/**
 * The temples-and-projects merge on records shaped like those already in a
 * live database: the schema is taken back to before the merge, legacy rows
 * are written, and the migration runs forward again. Nothing may be lost, no
 * relationship may be invented, and the merge must be undoable while nothing
 * new has been added.
 */
describe('Migration: unify temples and projects', () => {
  let testApp: TestApp;
  const ids: Record<string, string> = {};

  const select = <T extends object>(
    sql: string,
    replacements: Record<string, unknown> = {},
  ): Promise<T[]> =>
    testApp.sequelize.query<T>(sql, { replacements, type: QueryTypes.SELECT });
  const insert = async (sql: string, replacements = {}): Promise<string> => {
    const [row] = await select<{ id: string }>(
      `${sql} RETURNING id`,
      replacements,
    );
    return row.id;
  };

  beforeAll(async () => {
    testApp = await createTestApp();
    await truncateAll(testApp.sequelize);
    const accountant = await createStaff(testApp, [SystemRole.Accountant]);
    for (const later of LATER_MIGRATIONS)
      cli('db:migrate:undo', '--name', later);
    cli('db:migrate:undo', '--name', MIGRATION);

    // Temples with the single old status.
    ids.renovating = await insert(
      `INSERT INTO temples (name, slug, address_line1, city, state, country, status, publication_status, published_at)
       VALUES ('Old Temple', 'old-temple', 'Main road', 'Puri', 'Odisha', 'India', 'UNDER_RENOVATION', 'PUBLISHED', now())`,
    );
    ids.planned = await insert(
      `INSERT INTO temples (name, slug, address_line1, city, state, country, status, publication_status, published_at)
       VALUES ('Planned Temple', 'planned-temple', 'Main road', 'Ayodhya', 'Uttar Pradesh', 'India', 'PLANNED', 'PUBLISHED', now())`,
    );
    // The slug a new temple would take, to prove it gets a unique one.
    await insert(
      `INSERT INTO temples (name, slug, address_line1, city, state, country, status)
       VALUES ('Clash', 'new-shiv-temple', 'x', 'x', 'x', 'India', 'ACTIVE')`,
    );

    // A new temple that only existed as a project.
    ids.newTemple = await insert(
      `INSERT INTO projects (name, slug, project_type, status, publication_status, published_at, short_description,
                             description, vision, city, state, country, estimated_budget, approved_budget,
                             budget_currency, budget_public)
       VALUES ('New Shiv Temple', 'new-shiv-temple', 'NEW_TEMPLE', 'CONSTRUCTION', 'PUBLISHED', now(), 'Short',
               'Full plan', 'A temple for all', 'Nashik', 'Maharashtra', 'India', 1000, 900, 'INR', true)`,
    );
    ids.newMilestone = await insert(
      `INSERT INTO project_milestones (project_id, name, status, display_order, is_public)
       VALUES (:p, 'Foundation', 'IN_PROGRESS', 0, true)`,
      { p: ids.newTemple },
    );
    ids.newParcel = await insert(
      `INSERT INTO land_parcels (project_id, survey_number, land_area, land_unit, address, ownership_status,
                                 legal_verification_status, acquired_on)
       VALUES (:p, 'S-1', 2, 'ACRE', 'Plot 1', 'ACQUIRED', 'VERIFIED', '2025-01-01')`,
      { p: ids.newTemple },
    );
    await insert(
      `INSERT INTO project_updates (project_id, title, description, update_date, publication_status, published_at)
       VALUES (:p, 'Walls up', 'Done', '2025-02-01', 'PUBLISHED', now())`,
      { p: ids.newTemple },
    );
    await insert(
      `INSERT INTO project_components (project_id, name, category) VALUES (:p, 'Garbhagriha', 'TEMPLE_STRUCTURE')`,
      { p: ids.newTemple },
    );
    const media = await insert(
      `INSERT INTO media (kind, storage_key, original_filename, content_type, size_bytes, visibility)
       VALUES ('IMAGE', 'public/x.png', 'x.png', 'image/png', 10, 'PUBLIC')`,
    );
    ids.projectMedia = await insert(
      `INSERT INTO project_media (project_id, media_id, media_type, milestone_id, is_public)
       VALUES (:p, :m, 'PROGRESS', :ms, true)`,
      { p: ids.newTemple, m: media, ms: ids.newMilestone },
    );

    // A renovation of an existing temple.
    ids.renovation = await insert(
      `INSERT INTO projects (name, slug, project_type, status, temple_id, vision, publication_status)
       VALUES ('Roof repair', 'roof-repair', 'TEMPLE_RENOVATION', 'PLANNING', :t, 'Safe roof', 'DRAFT')`,
      { t: ids.renovating },
    );
    const category = (
      await select<{ id: string }>(
        'SELECT id FROM expense_categories ORDER BY code LIMIT 1',
      )
    )[0].id;
    ids.expense = await insert(
      `INSERT INTO expenses (expense_number, expense_category_id, project_id, title, amount, currency, expense_date,
                             payment_method, created_by)
       VALUES ('EXP-2025-000001', :c, :p, 'Tiles', 50, 'INR', '2025-03-01', 'CASH', :u)`,
      { c: category, p: ids.renovation, u: accountant.id },
    );

    // Two projects of one temple: their differing values must not be guessed between.
    const principle = (
      await select<{ id: string }>(
        'SELECT id FROM temple_design_principles ORDER BY code LIMIT 1',
      )
    )[0].id;
    for (const [name, vision] of [
      ['Hall', 'Hall vision'],
      ['Kitchen', 'Kitchen vision'],
    ]) {
      const project = await insert(
        `INSERT INTO projects (name, slug, project_type, status, temple_id, vision)
         VALUES (:name, lower(:name), 'FACILITY_DEVELOPMENT', 'PLANNING', :t, :vision)`,
        { name, vision, t: ids.planned },
      );
      await insert(
        `INSERT INTO project_design_principles (project_id, design_principle_id) VALUES (:p, :d)`,
        { p: project, d: principle },
      );
    }

    // A project with no temple that is not a new temple: left for an administrator.
    ids.orphan = await insert(
      `INSERT INTO projects (name, slug, project_type, status) VALUES ('Ghat steps', 'ghat-steps', 'INFRASTRUCTURE', 'PLANNING')`,
    );

    cli('db:migrate');
  }, CLI_TIMEOUT_MS);

  afterAll(async () => {
    await truncateAll(testApp.sequelize);
    await testApp.close();
  });

  it('splits the old temple status into a development stage and a visitor status', async () => {
    const rows = await select<{
      slug: string;
      development_status: string;
      operational_status: string;
      legacy_status: string | null;
    }>(
      `SELECT slug, development_status, operational_status, legacy_status FROM temples
        WHERE created_from_project_id IS NULL ORDER BY slug`,
    );
    expect(rows).toEqual([
      {
        slug: 'new-shiv-temple',
        development_status: 'COMPLETED',
        operational_status: 'OPEN',
        legacy_status: 'ACTIVE',
      },
      {
        slug: 'old-temple',
        development_status: 'UNDER_RENOVATION',
        operational_status: 'TEMPORARILY_CLOSED',
        legacy_status: 'UNDER_RENOVATION',
      },
      {
        slug: 'planned-temple',
        development_status: 'LAND_PURCHASED',
        operational_status: 'NOT_OPEN',
        legacy_status: 'PLANNED',
      },
    ]);
  });

  it('turns a NEW_TEMPLE project without a temple into a temple that owns its records', async () => {
    const [temple] = await select<Record<string, unknown>>(
      `SELECT * FROM temples WHERE created_from_project_id = :p`,
      { p: ids.newTemple },
    );
    expect(temple).toMatchObject({
      name: 'New Shiv Temple',
      development_status: 'WORK_STARTED',
      operational_status: 'NOT_OPEN',
      short_description: 'Short',
      development_plan: null,
      description: 'Full plan',
      vision: 'A temple for all',
      city: 'Nashik',
      estimated_budget: '1000.00',
      approved_budget: '900.00',
      budget_public: true,
      publication_status: 'PUBLISHED',
    });
    expect(temple.slug).not.toBe('new-shiv-temple');
    const templeId = temple.id as string;
    for (const table of [
      'temple_milestones',
      'land_parcels',
      'temple_updates',
      'temple_components',
    ]) {
      const rows = await select<{
        temple_id: string;
        legacy_project_id: string;
      }>(
        `SELECT temple_id, legacy_project_id FROM ${table} WHERE legacy_project_id = :p`,
        { p: ids.newTemple },
      );
      expect(rows).toEqual([
        { temple_id: templeId, legacy_project_id: ids.newTemple },
      ]);
    }
    const media = await select<Record<string, unknown>>(
      `SELECT temple_id, media_type, milestone_id FROM temple_media WHERE legacy_project_media_id = :m`,
      { m: ids.projectMedia },
    );
    expect(media).toEqual([
      {
        temple_id: templeId,
        media_type: 'GALLERY',
        milestone_id: ids.newMilestone,
      },
    ]);
    // The project row is kept as history.
    const [project] = await select<Record<string, unknown>>(
      'SELECT temple_id, merged_into_temple_at FROM projects WHERE id = :p',
      { p: ids.newTemple },
    );
    expect(project.temple_id).toBe(templeId);
    expect(project.merged_into_temple_at).not.toBeNull();
  });

  it('merges a project into its temple without changing a stage it cannot know', async () => {
    const [temple] = await select<Record<string, unknown>>(
      'SELECT vision, development_status FROM temples WHERE id = :t',
      { t: ids.renovating },
    );
    expect(temple).toEqual({
      vision: 'Safe roof',
      development_status: 'UNDER_RENOVATION',
    });
    const [expense] = await select<Record<string, unknown>>(
      'SELECT temple_id, legacy_project_id FROM expenses WHERE id = :e',
      { e: ids.expense },
    );
    expect(expense).toEqual({
      temple_id: ids.renovating,
      legacy_project_id: ids.renovation,
    });
  });

  it('never guesses between two projects of one temple, and keeps every design principle link', async () => {
    const [temple] = await select<Record<string, unknown>>(
      'SELECT vision FROM temples WHERE id = :t',
      { t: ids.planned },
    );
    expect(temple.vision).toBeNull();
    const links = await select<{ temple_id: string | null }>(
      `SELECT l.temple_id FROM temple_design_principle_links l
         JOIN projects p ON p.id = l.legacy_project_id
        WHERE p.temple_id = :t ORDER BY l.temple_id NULLS LAST`,
      { t: ids.planned },
    );
    expect(links).toEqual([{ temple_id: ids.planned }, { temple_id: null }]);
  });

  it('leaves a project with no clear temple unmerged, with a note', async () => {
    const [project] = await select<Record<string, unknown>>(
      'SELECT temple_id, merged_into_temple_at, merge_note FROM projects WHERE id = :p',
      { p: ids.orphan },
    );
    expect(project).toMatchObject({
      temple_id: null,
      merged_into_temple_at: null,
    });
    expect(project.merge_note).toEqual(expect.any(String));
    expect(
      await select('SELECT 1 FROM temples WHERE name = :n', {
        n: 'Ghat steps',
      }),
    ).toHaveLength(0);
  });

  it('renames the project permissions and keeps their grants', async () => {
    const grants = await select<{ role: string; code: string }>(
      `SELECT r.code AS role, p.code FROM role_permissions rp
         JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.id = rp.permission_id
        WHERE r.code = 'PROJECT_MANAGER' ORDER BY p.code`,
    );
    expect(grants.map((g) => g.code)).toEqual(
      expect.arrayContaining([
        'temple_development.read',
        'temple_progress.manage',
      ]),
    );
    expect(
      await select(`SELECT 1 FROM permissions WHERE code LIKE 'project%'`),
    ).toHaveLength(0);
  });

  it('writes one history entry per merged project', async () => {
    const rows = await select<{ entity_id: string }>(
      `SELECT entity_id FROM audit_logs WHERE action = 'temple.legacy_project_merged'`,
    );
    expect(rows).toHaveLength(4);
  });

  it(
    'can be undone while nothing new has been recorded',
    () => {
      for (const later of LATER_MIGRATIONS)
        cli('db:migrate:undo', '--name', later);
      cli('db:migrate:undo', '--name', MIGRATION);
      cli('db:migrate');
    },
    CLI_TIMEOUT_MS,
  );
});
