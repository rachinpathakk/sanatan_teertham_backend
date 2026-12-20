import { Module } from '@nestjs/common';
import { LoggerModule as PinoLoggerModule } from 'nestjs-pino';

import { appConfig, type AppConfig } from '../config/app.config';
import { loggerConfig, type LoggerConfig } from '../config/logger.config';
import { buildPinoParams } from './pino-options.factory';

/**
 * Structured logging with Pino (via nestjs-pino).
 *
 * Why Pino over Winston: it is several times faster, emits JSON natively, and
 * moves formatting and file rotation to worker-thread transports so logging
 * barely touches request latency. pino-http gives per-request logs with
 * response time out of the box.
 *
 * Use Nest's standard Logger anywhere; it is routed through Pino:
 *
 *   private readonly logger = new Logger(TemplesService.name);
 *   this.logger.log({ templeId }, 'Temple published');
 */
@Module({
  imports: [
    PinoLoggerModule.forRootAsync({
      inject: [appConfig.KEY, loggerConfig.KEY],
      useFactory: (app: AppConfig, logger: LoggerConfig) =>
        buildPinoParams(app, logger),
    }),
  ],
})
export class LoggerModule {}
