import { appConfig } from './app.config';
import { databaseConfig } from './database.config';
import { jwtConfig } from './jwt.config';
import { loggerConfig } from './logger.config';
import { organisationConfig } from './organisation.config';
import { paymentsConfig } from './payments.config';
import { storageConfig } from './storage.config';

/**
 * Every namespaced configuration factory. Inject one with full typing:
 *
 *   constructor(@Inject(appConfig.KEY) private readonly app: AppConfig) {}
 */
export const configuration = [
  appConfig,
  databaseConfig,
  jwtConfig,
  loggerConfig,
  organisationConfig,
  paymentsConfig,
  storageConfig,
];

/**
 * Env files are loaded most-specific first; values already present in
 * `process.env` (Docker, CI, the shell) always win over files.
 */
export function resolveEnvFilePaths(
  nodeEnv = process.env.NODE_ENV ?? 'development',
): string[] {
  if (nodeEnv === 'test') {
    // Never fall back to `.env` in tests: it points at the development database.
    return ['.env.test.local', '.env.test'];
  }
  return [`.env.${nodeEnv}.local`, `.env.${nodeEnv}`, '.env'];
}

export {
  appConfig,
  databaseConfig,
  jwtConfig,
  loggerConfig,
  organisationConfig,
  paymentsConfig,
  storageConfig,
};
export type { AppConfig } from './app.config';
export type { DatabaseConfig } from './database.config';
export type { JwtConfig } from './jwt.config';
export type { LoggerConfig } from './logger.config';
export type { OrganisationConfig } from './organisation.config';
export type { PaymentsConfig } from './payments.config';
export type { StorageConfig } from './storage.config';
