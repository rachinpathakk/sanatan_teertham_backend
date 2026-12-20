import type { Server } from 'node:http';

import { Logger as NestLogger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';

import { AppModule, ObserveInstrument } from './app.module';
import { configureApp } from './app.setup';
import { appConfig, type AppConfig } from './config/app.config';
import { VIDEO_UPLOAD_TIMEOUT_MS } from './modules/media/media.constants';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    instrument: ObserveInstrument,
    // Hold startup logs until Pino is in place, so every line is structured.
    bufferLogs: true,
    // Body parsers are registered by configureApp with explicit size limits.
    bodyParser: false,
    // Keep the exact request bytes (req.rawBody): payment webhook signatures
    // are computed over the raw body.
    rawBody: true,
  });
  app.useLogger(app.get(Logger));

  const config = app.get<AppConfig>(appConfig.KEY);
  configureApp(app, config);

  const server: Server = app.getHttpServer();
  // Keep-alive slightly above typical load balancer idle timeouts (60s) to
  // avoid 502s from reused-but-closed connections.
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  // Whole-request limit (Node's default is 5 min): long enough for a large
  // video upload (VIDEO_UPLOAD_TIMEOUT_MS). Slow-header attacks are still cut
  // off by headersTimeout, and handlers by the per-route TimeoutInterceptor.
  server.requestTimeout = VIDEO_UPLOAD_TIMEOUT_MS + 60_000;

  await app.listen(config.port);

  // enableShutdownHooks() closes the server and DB pool on SIGTERM/SIGINT.
  // If that hangs (stuck connection, slow request), exit anyway so the
  // orchestrator is not left waiting.
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, () => {
      setTimeout(() => {
        fatal(
          `Graceful shutdown exceeded ${config.shutdownTimeoutMs}ms`,
          signal,
        );
        process.exit(1);
      }, config.shutdownTimeoutMs).unref();
    });
  }

  const logger = new NestLogger('Bootstrap');
  logger.log(
    {
      port: config.port,
      basePath: `/${config.apiPrefix}/v${config.defaultVersion}`,
      swagger: config.swagger.enabled
        ? `/${config.apiPrefix}/${config.swagger.path}`
        : 'disabled',
    },
    `${config.name} started`,
  );
}

function fatal(message: string, error: unknown): void {
  // Pino may not be initialised yet (e.g. invalid env), so use stderr directly.
  // Error messages here never include secret values (Joi reports keys only).
  process.stderr.write(
    `${JSON.stringify({
      level: 'fatal',
      time: new Date().toISOString(),
      msg: message,
      err:
        error instanceof Error
          ? { name: error.name, message: error.message, stack: error.stack }
          : String(error),
    })}\n`,
  );
}

process.on('unhandledRejection', (reason) => {
  fatal('Unhandled promise rejection', reason);
  process.exit(1);
});

process.on('uncaughtException', (error) => {
  fatal('Uncaught exception', error);
  process.exit(1);
});

bootstrap().catch((error: unknown) => {
  fatal('Application failed to start', error);
  process.exit(1);
});
