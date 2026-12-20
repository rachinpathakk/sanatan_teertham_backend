import { registerAs } from '@nestjs/config';

import { parseBoolean } from '../common/utils/env.util';

export type LogLevel =
  'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';

export const loggerConfig = registerAs('logger', () => ({
  level: (process.env.LOG_LEVEL ?? 'info') as LogLevel,
  pretty: parseBoolean(process.env.LOG_PRETTY),
  file: {
    enabled: parseBoolean(process.env.LOG_FILE_ENABLED),
    dir: process.env.LOG_FILE_DIR ?? 'logs',
    frequency: (process.env.LOG_FILE_FREQUENCY ?? 'daily') as
      'daily' | 'hourly',
    maxSize: process.env.LOG_FILE_MAX_SIZE ?? '20m',
    retentionCount: Number(process.env.LOG_FILE_RETENTION_COUNT ?? 14),
  },
}));

export type LoggerConfig = ReturnType<typeof loggerConfig>;
