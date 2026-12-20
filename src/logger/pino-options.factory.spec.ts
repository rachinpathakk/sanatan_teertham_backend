import { Writable } from 'node:stream';

import type { Options } from 'pino-http';
import pino from 'pino';

import type { AppConfig } from '../config/app.config';
import type { LoggerConfig } from '../config/logger.config';
import { buildPinoParams, REDACTED } from './pino-options.factory';

const app = { name: 'Test API', nodeEnv: 'test' } as AppConfig;
const loggerConfig: LoggerConfig = {
  level: 'info',
  pretty: false,
  file: {
    enabled: false,
    dir: 'logs',
    frequency: 'daily',
    maxSize: '20m',
    retentionCount: 14,
  },
};

function pinoOptions(config: LoggerConfig = loggerConfig): Options {
  return buildPinoParams(app, config).pinoHttp as Options;
}

/** Builds a real Pino logger with our options, capturing output lines. */
function captureLogger(): {
  logger: pino.Logger;
  lines: () => Record<string, unknown>[];
} {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _enc, done) {
      chunks.push(chunk.toString());
      done();
    },
  });
  const { redact, serializers, base, messageKey } = pinoOptions();
  const logger = pino({ redact, serializers, base, messageKey }, stream);
  return {
    logger,
    lines: () => chunks.map((c) => JSON.parse(c) as Record<string, unknown>),
  };
}

describe('Pino logging options', () => {
  it('redacts credentials wherever they appear in a logged object', () => {
    const { logger, lines } = captureLogger();

    logger.info(
      {
        password: 'p@ss',
        body: {
          refreshToken: 'rt',
          accessToken: 'at',
          nested: { passwordHash: 'h' },
        },
        headers: { authorization: 'Bearer x', cookie: 'sid=1' },
      },
      'test',
    );

    const output = JSON.stringify(lines()[0]);
    for (const secret of ['p@ss', '"rt"', '"at"', '"h"', 'Bearer x', 'sid=1']) {
      expect(output).not.toContain(secret);
    }
    expect(output).toContain(REDACTED);
  });

  it('serialises requests without headers or body', () => {
    const { logger, lines } = captureLogger();
    const req = {
      id: 'req-1',
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { authorization: 'Bearer secret', 'user-agent': 'jest' },
      body: { password: 'secret' },
      socket: { remoteAddress: '127.0.0.1' },
    };

    logger.info({ req }, 'request');

    expect(lines()[0].req).toEqual({
      id: 'req-1',
      method: 'POST',
      url: '/api/v1/auth/login',
      remoteAddress: '127.0.0.1',
      userAgent: 'jest',
    });
  });

  it('logs 5xx as error, 4xx as warn and the rest as info', () => {
    const level = pinoOptions().customLogLevel as (
      req: unknown,
      res: { statusCode: number },
      err?: Error,
    ) => string;
    expect(level({}, { statusCode: 503 })).toBe('error');
    expect(level({}, { statusCode: 200 }, new Error('x'))).toBe('error');
    expect(level({}, { statusCode: 404 })).toBe('warn');
    expect(level({}, { statusCode: 201 })).toBe('info');
  });

  it('skips logging of health probes', () => {
    const { ignore } = pinoOptions().autoLogging as {
      ignore: (req: { url: string }) => boolean;
    };
    expect(ignore({ url: '/api/v1/health/live' })).toBe(true);
    expect(ignore({ url: '/api/v1/health/ready' })).toBe(true);
    expect(ignore({ url: '/api/v1/health' })).toBe(false);
    expect(ignore({ url: '/api/v1/users' })).toBe(false);
  });

  it('writes JSON to stdout by default and adds rotating files when enabled', () => {
    expect(pinoOptions().transport).toBeUndefined();

    const withFiles = pinoOptions({
      ...loggerConfig,
      file: { ...loggerConfig.file, enabled: true },
    });
    const targets = (
      withFiles.transport as { targets: { target: string }[] }
    ).targets.map((t) => t.target);
    expect(targets).toEqual(['pino/file', 'pino-roll']);

    const pretty = pinoOptions({ ...loggerConfig, pretty: true });
    expect(
      (pretty.transport as { targets: { target: string }[] }).targets[0].target,
    ).toBe('pino-pretty');
  });
});
