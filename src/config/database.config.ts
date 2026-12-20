import { registerAs } from '@nestjs/config';

import { parseBoolean } from '../common/utils/env.util';

export const databaseConfig = registerAs('database', () => ({
  host: process.env.DATABASE_HOST ?? 'localhost',
  port: Number(process.env.DATABASE_PORT ?? 5432),
  name: process.env.DATABASE_NAME ?? '',
  username: process.env.DATABASE_USERNAME ?? '',
  password: process.env.DATABASE_PASSWORD ?? '',
  ssl: parseBoolean(process.env.DATABASE_SSL),
  sslRejectUnauthorized: parseBoolean(
    process.env.DATABASE_SSL_REJECT_UNAUTHORIZED,
    true,
  ),
  pool: {
    max: Number(process.env.DATABASE_POOL_MAX ?? 10),
    min: Number(process.env.DATABASE_POOL_MIN ?? 0),
    acquireMs: Number(process.env.DATABASE_POOL_ACQUIRE_MS ?? 30000),
    idleMs: Number(process.env.DATABASE_POOL_IDLE_MS ?? 10000),
  },
  connectTimeoutMs: Number(process.env.DATABASE_CONNECT_TIMEOUT_MS ?? 10000),
  statementTimeoutMs: Number(
    process.env.DATABASE_STATEMENT_TIMEOUT_MS ?? 30000,
  ),
  retryAttempts: Number(process.env.DATABASE_RETRY_ATTEMPTS ?? 5),
  retryDelayMs: Number(process.env.DATABASE_RETRY_DELAY_MS ?? 3000),
  logging: parseBoolean(process.env.DATABASE_LOGGING),
}));

export type DatabaseConfig = ReturnType<typeof databaseConfig>;
