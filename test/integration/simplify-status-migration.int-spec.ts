import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

import { QueryTypes } from 'sequelize';

import { createTestApp, truncateAll, type TestApp } from '../utils/test-app';

const MIGRATION = '20261215000019-simplify-temple-development-status.js';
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

/** Every old stage and the status it becomes. */
const MAPPING: Array<[string, string]> = [
  ['PLANNED', 'LAND_PURCHASED'],
  ['LAND_IDENTIFICATION', 'LAND_PURCHASED'],
  ['LAND_ACQUISITION', 'LAND_PURCHASED'],
  ['DOCUMENTATION', 'LAND_PURCHASED'],
  ['DESIGN_AND_APPROVAL', 'LAND_PURCHASED'],
  ['UNDER_CONSTRUCTION', 'WORK_STARTED'],
  ['CANCELLED', 'ON_HOLD'],
  ['ON_HOLD', 'ON_HOLD'],
  ['UNDER_RENOVATION', 'UNDER_RENOVATION'],
  ['COMPLETED', 'COMPLETED'],
];

describe('Migration: simplify temple development statuses', () => {
  let testApp: TestApp;

  const statuses = async (): Promise<Record<string, string>> => {
    const rows = await testApp.sequelize.query<{
      name: string;
      development_status: string;
    }>('SELECT name, development_status FROM temples', {
      type: QueryTypes.SELECT,
    });
    return Object.fromEntries(
      rows.map((row) => [row.name, row.development_status]),
    );
  };

  beforeAll(async () => {
    testApp = await createTestApp();
    await truncateAll(testApp.sequelize);
    cli('db:migrate:undo', '--name', MIGRATION);
    for (const [old] of MAPPING) {
      await testApp.sequelize.query(
        `INSERT INTO temples (name, slug, development_status, operational_status, publication_status, published_at)
         VALUES (:old, replace(lower(:old), '_', '-'), :old, 'OPEN', 'PUBLISHED', now())`,
        { replacements: { old } },
      );
    }
    await testApp.sequelize.query(
      `INSERT INTO land_parcels (temple_id, survey_number, land_area, land_unit, address)
       SELECT id, 'S-1', 2, 'ACRE', 'Plot 1' FROM temples WHERE name = 'PLANNED'`,
    );
    cli('db:migrate');
  }, CLI_TIMEOUT_MS);

  afterAll(async () => {
    await truncateAll(testApp.sequelize);
    await testApp.close();
  });

  it('maps every old stage, keeps the old value, the visitor status and the land records', async () => {
    expect(await statuses()).toEqual(Object.fromEntries(MAPPING));
    const rows = await testApp.sequelize.query<{
      name: string;
      legacy: string | null;
      operational_status: string;
    }>(
      'SELECT name, legacy_development_status AS legacy, operational_status FROM temples',
      { type: QueryTypes.SELECT },
    );
    for (const row of rows) {
      const changed = MAPPING.some(([o, n]) => o === row.name && o !== n);
      expect(row.legacy).toBe(changed ? row.name : null);
      expect(row.operational_status).toBe('OPEN');
    }
    const [counts] = await testApp.sequelize.query<Record<string, string>>(
      `SELECT (SELECT count(*) FROM land_parcels) AS parcels,
              (SELECT count(*) FROM audit_logs WHERE action = 'temple.development_status_simplified') AS audited`,
      { type: QueryTypes.SELECT },
    );
    expect(counts).toEqual({ parcels: '1', audited: '7' });
  });

  it(
    'restores the exact old stages when undone',
    async () => {
      // Changed since the migration: the closest old stage is used instead.
      await testApp.sequelize.query(
        `UPDATE temples SET development_status = 'WORK_STARTED' WHERE name = 'DOCUMENTATION'`,
      );
      cli('db:migrate:undo', '--name', MIGRATION);
      const restored = await statuses();
      cli('db:migrate');
      expect(restored).toEqual({
        ...Object.fromEntries(MAPPING.map(([old]) => [old, old])),
        DOCUMENTATION: 'UNDER_CONSTRUCTION',
      });
    },
    CLI_TIMEOUT_MS,
  );
});
