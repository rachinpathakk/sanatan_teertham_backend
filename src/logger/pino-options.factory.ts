import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';

import type { Params } from 'nestjs-pino';
import type { TransportTargetOptions } from 'pino';

import type { AppConfig } from '../config/app.config';
import type { LoggerConfig } from '../config/logger.config';
import type { AppRequest } from '../shared/types/request.types';

export const REDACTED = '[REDACTED]';

/**
 * Paths removed from every log line, wherever they appear in the logged
 * object. Headers are not serialized at all (see `serializers.req`), but these
 * paths also protect objects passed explicitly to the logger.
 */
export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  'headers.authorization',
  'headers.cookie',
  ...[
    'password',
    'newPassword',
    'currentPassword',
    'passwordHash',
    'token',
    'accessToken',
    'refreshToken',
    'tokenHash',
    'secret',
    'authorization',
    'cookie',
  ].flatMap((key) => [key, `*.${key}`, `*.*.${key}`]),
];

/** Health probes run every few seconds; logging them only adds noise. */
const IGNORED_PATHS = /\/health\/(live|ready)(\?|$)/;

interface SerializedRequest {
  id: string;
  method: string;
  url: string;
  remoteAddress?: string;
  userAgent?: string;
}

export function buildPinoParams(app: AppConfig, logger: LoggerConfig): Params {
  return {
    pinoHttp: {
      level: logger.level,
      // Standard ECS-ish base fields; never include hostnames/credentials.
      base: { service: app.name, env: app.nodeEnv },
      messageKey: 'msg',
      redact: { paths: REDACT_PATHS, censor: REDACTED },
      // requestIdMiddleware already assigned req.id; this is only a fallback.
      genReqId: (req: IncomingMessage) =>
        (req as AppRequest).id ?? randomUUID(),
      customLogLevel: (
        _req: IncomingMessage,
        res: ServerResponse,
        err?: Error,
      ) => {
        if (err || res.statusCode >= 500) return 'error';
        if (res.statusCode >= 400) return 'warn';
        return 'info';
      },
      customProps: (req: IncomingMessage) => ({
        requestId: (req as AppRequest).id,
        userId: (req as AppRequest).user?.id,
      }),
      autoLogging: {
        ignore: (req: IncomingMessage) => IGNORED_PATHS.test(req.url ?? ''),
      },
      // Whitelist what is logged about a request: no headers, no body.
      serializers: {
        req: (
          req: IncomingMessage & { id?: string; raw?: IncomingMessage },
        ): SerializedRequest => ({
          id: req.id ?? '',
          method: req.method ?? '',
          url: req.url ?? '',
          remoteAddress: req.socket?.remoteAddress,
          userAgent: req.headers?.['user-agent'],
        }),
        res: (res: ServerResponse) => ({ statusCode: res.statusCode }),
      },
      transport: buildTransport(logger),
    },
    // `context` (the Nest logger name) is a nicer key in log tooling.
    renameContext: 'context',
  };
}

/**
 * Transports run in a worker thread, so formatting and file I/O stay off the
 * request path. Production writes JSON to stdout (collected by the platform),
 * optionally also to rotating files.
 */
function buildTransport(
  logger: LoggerConfig,
): { targets: TransportTargetOptions[] } | undefined {
  const targets: TransportTargetOptions[] = [];

  if (logger.pretty) {
    targets.push({
      target: 'pino-pretty',
      level: logger.level,
      options: {
        singleLine: true,
        translateTime: 'SYS:standard',
        ignore: 'pid,hostname,service,env',
      },
    });
  } else if (logger.file.enabled) {
    // A transport replaces the default stdout destination, so add it back.
    targets.push({
      target: 'pino/file',
      level: logger.level,
      options: { destination: 1 },
    });
  }

  if (logger.file.enabled) {
    targets.push({
      target: 'pino-roll',
      level: logger.level,
      options: {
        file: join(logger.file.dir, 'app'),
        extension: '.log',
        frequency: logger.file.frequency,
        size: logger.file.maxSize,
        dateFormat: 'yyyy-MM-dd',
        mkdir: true,
        limit: { count: logger.file.retentionCount },
      },
    });
  }

  return targets.length > 0 ? { targets } : undefined;
}
