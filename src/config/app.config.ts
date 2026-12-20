import { registerAs } from '@nestjs/config';

import { Environment } from '../common/enums/environment.enum';
import { parseBoolean, parseCsv } from '../common/utils/env.util';

export const appConfig = registerAs('app', () => {
  const nodeEnv = (process.env.NODE_ENV ??
    Environment.Development) as Environment;

  return {
    nodeEnv,
    isProduction: nodeEnv === Environment.Production,
    isDevelopment: nodeEnv === Environment.Development,
    isTest: nodeEnv === Environment.Test,
    name: process.env.APP_NAME ?? 'Sanatan Teertham API',
    port: Number(process.env.PORT ?? 3000),
    apiPrefix: process.env.API_PREFIX ?? 'api',
    defaultVersion: process.env.API_DEFAULT_VERSION ?? '1',
    corsOrigins: parseCsv(process.env.CORS_ORIGINS),
    bodyLimit: process.env.BODY_LIMIT ?? '1mb',
    requestTimeoutMs: Number(process.env.REQUEST_TIMEOUT_MS ?? 30000),
    trustProxy: parseBoolean(process.env.TRUST_PROXY),
    throttle: {
      ttlMs: Number(process.env.THROTTLE_TTL_MS ?? 60000),
      limit: Number(process.env.THROTTLE_LIMIT ?? 100),
    },
    /**
     * POST /auth/register. Off by default: staff accounts are created by the
     * seeder (SEED_SUPER_ADMIN_*) and by administrators (POST /users).
     */
    publicRegistrationEnabled: parseBoolean(
      process.env.AUTH_PUBLIC_REGISTRATION_ENABLED,
    ),
    swagger: {
      enabled: parseBoolean(process.env.SWAGGER_ENABLED),
      path: process.env.SWAGGER_PATH ?? 'docs',
    },
    shutdownTimeoutMs: Number(process.env.SHUTDOWN_TIMEOUT_MS ?? 10000),
    observe: {
      appKey: process.env.OBSERVE_APP_KEY ?? '',
      appSecret: process.env.OBSERVE_APP_SECRET ?? '',
    },
  };
});

export type AppConfig = ReturnType<typeof appConfig>;
