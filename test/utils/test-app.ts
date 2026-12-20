import type { NestExpressApplication } from '@nestjs/platform-express';
import { getConnectionToken } from '@nestjs/sequelize';
import { Test, type TestingModule } from '@nestjs/testing';
import type { Sequelize } from 'sequelize-typescript';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { appConfig, type AppConfig } from '../../src/config/app.config';
import {
  paymentsConfig,
  type PaymentsConfig,
} from '../../src/config/payments.config';
// eslint-disable-next-line @typescript-eslint/no-require-imports -- the seed helpers are CommonJS (shared with sequelize-cli)
const { seedAllReferenceData } =
  require('../../src/database/utils/reference-data') as {
    seedAllReferenceData: (
      sequelize: Sequelize,
      transaction: unknown,
    ) => Promise<void>;
  };

export interface TestApp {
  app: NestExpressApplication;
  module: TestingModule;
  sequelize: Sequelize;
  close: () => Promise<void>;
}

export interface TestAppOptions {
  /** Overrides on top of the app config read from .env.test. */
  app?: Partial<AppConfig>;
  /** Payment gateway settings, e.g. pointing at a FakeRazorpay. Default: payments not configured. */
  payments?: {
    keyId: string;
    keySecret: string;
    webhookSecret: string;
    apiBaseUrl: string;
    holdMinutes?: number;
  };
}

/**
 * Boots the real AppModule with the same HTTP setup as production
 * (configureApp), against the test database.
 */
export async function createTestApp(
  options: TestAppOptions = {},
): Promise<TestApp> {
  let builder = Test.createTestingModule({
    imports: [AppModule],
  });
  if (options.payments) {
    const { holdMinutes = 30, ...razorpay } = options.payments;
    const config: PaymentsConfig = {
      razorpay,
      gatewayTimeoutMs: 5000,
      registrationHoldMinutes: holdMinutes,
    };
    builder = builder.overrideProvider(paymentsConfig.KEY).useValue(config);
  }
  if (options.app) {
    builder = builder
      .overrideProvider(appConfig.KEY)
      .useValue({ ...appConfig(), ...options.app });
  }
  const module = await builder.compile();
  const app = module.createNestApplication<NestExpressApplication>({
    bodyParser: false,
    rawBody: true,
    logger: false,
  });
  configureApp(app, app.get<AppConfig>(appConfig.KEY));
  await app.init();

  const sequelize = module.get<Sequelize>(getConnectionToken());
  return { app, module, sequelize, close: () => app.close() };
}

/**
 * Sequelize CLI bookkeeping (migrationStorageTableName / seederStorageTableName
 * in src/database/sequelize-cli.config.js): never test data, never truncated.
 */
const KEPT_TABLES = new Set(['sequelize_meta', 'sequelize_seeds']);

/**
 * Empties every application table (the migrated schema stays), then restores
 * the reference data the app needs to work: roles, permissions and their
 * grants, expense categories, the facility catalogue and design principles.
 * Only ever runs against the _test database (see force-test-env.ts).
 */
export async function truncateAll(sequelize: Sequelize): Promise<void> {
  const [rows] = await sequelize.query(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public'",
  );
  const tables = (rows as Array<{ tablename: string }>)
    .map((row) => row.tablename)
    .filter((name) => !KEPT_TABLES.has(name))
    .map((name) => `"${name}"`);
  if (tables.length > 0) {
    await sequelize.query(
      `TRUNCATE TABLE ${tables.join(', ')} RESTART IDENTITY CASCADE`,
    );
  }
  await sequelize.transaction((transaction) =>
    seedAllReferenceData(sequelize, transaction),
  );
}
