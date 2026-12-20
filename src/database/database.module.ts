import { Global, Logger, Module } from '@nestjs/common';
import {
  SequelizeModule,
  type SequelizeModuleOptions,
} from '@nestjs/sequelize';

import { appConfig, type AppConfig } from '../config/app.config';
import { databaseConfig, type DatabaseConfig } from '../config/database.config';
import { DocumentNumberService } from './document-number.service';
import { DATABASE_MODELS } from './models';
import { TransactionManager } from './transaction.manager';

const sqlLogger = new Logger('Sequelize');

export function buildSequelizeOptions(
  db: DatabaseConfig,
  app: AppConfig,
): SequelizeModuleOptions {
  return {
    dialect: 'postgres',
    host: db.host,
    port: db.port,
    database: db.name,
    username: db.username,
    password: db.password,

    // Models are registered centrally (see ./models.ts). Schema changes are
    // made ONLY by migrations: never let Sequelize create/alter tables.
    models: DATABASE_MODELS,
    autoLoadModels: false,
    synchronize: false,

    // Startup connection retries, handled by @nestjs/sequelize. Each attempt
    // and failure is logged without credentials.
    retryAttempts: db.retryAttempts,
    retryDelay: db.retryDelayMs,

    pool: {
      max: db.pool.max,
      min: db.pool.min,
      acquire: db.pool.acquireMs,
      idle: db.pool.idleMs,
      evict: 1000,
    },

    dialectOptions: {
      application_name: app.name,
      connectionTimeoutMillis: db.connectTimeoutMs,
      // Server-side bound on a single statement; 0 disables it.
      statement_timeout: db.statementTimeoutMs,
      ssl: db.ssl
        ? { require: true, rejectUnauthorized: db.sslRejectUnauthorized }
        : false,
    },

    define: {
      underscored: true,
      timestamps: true,
    },

    // SQL text can contain bound values, so query logging is opt-in and is
    // rejected by env validation in production.
    benchmark: db.logging,
    logging: db.logging
      ? (sql: string, timingMs?: number) =>
          sqlLogger.debug({ durationMs: timingMs }, sql)
      : false,
  };
}

/**
 * PostgreSQL connection via sequelize-typescript. Global so any module can
 * inject `Sequelize`, `TransactionManager` or `DocumentNumberService` without
 * re-importing it; feature modules still call `SequelizeModule.forFeature()`
 * for the models their repositories inject.
 */
@Global()
@Module({
  imports: [
    SequelizeModule.forRootAsync({
      inject: [databaseConfig.KEY, appConfig.KEY],
      useFactory: buildSequelizeOptions,
    }),
  ],
  providers: [TransactionManager, DocumentNumberService],
  exports: [TransactionManager, DocumentNumberService],
})
export class DatabaseModule {}
