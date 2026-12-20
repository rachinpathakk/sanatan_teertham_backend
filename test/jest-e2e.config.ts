import type { Config } from 'jest';

/**
 * Integration (`*.int-spec.ts`) and end-to-end (`*.e2e-spec.ts`) tests.
 * They run against the isolated test database from `.env.test`
 * (start it with `npm run test:db:up`). globalSetup resets its schema by
 * re-running all migrations, so tests also verify the migrations themselves.
 */
const config: Config = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: '..',
  roots: ['<rootDir>/test'],
  testRegex: '\\.(e2e|int)-spec\\.ts$',
  transform: {
    '^.+\\.(t|j)s$': 'ts-jest',
  },
  setupFiles: ['<rootDir>/test/setup/force-test-env.ts'],
  globalSetup: '<rootDir>/test/setup/global-setup.ts',
  testEnvironment: 'node',
  testTimeout: 30000,
};

export default config;
