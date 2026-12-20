import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import {
  APP_FILTER,
  APP_GUARD,
  APP_INTERCEPTOR,
  APP_PIPE,
  Reflector,
} from '@nestjs/core';
import { createObserveModule } from '@nestjs/observe';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';

import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { RequestContextInterceptor } from './common/interceptors/request-context.interceptor';
import { ResponseInterceptor } from './common/interceptors/response.interceptor';
import { TimeoutInterceptor } from './common/interceptors/timeout.interceptor';
import type { AppRequest } from './shared/types/request.types';
import { createValidationPipe } from './common/pipes/validation.pipe';
import { appConfig, type AppConfig } from './config/app.config';
import { configuration, resolveEnvFilePaths } from './config/configuration';
import { validationSchema } from './config/validation.schema';
import { DatabaseModule } from './database/database.module';
import { LoggerModule } from './logger/logger.module';
import { AccessControlModule } from './modules/access-control/access-control.module';
import { PermissionsGuard } from './modules/access-control/guards/permissions.guard';
import { AuditModule } from './modules/audit/audit.module';
import { MediaModule } from './modules/media/media.module';
import { AuthModule } from './modules/auth/auth.module';
import { JwtAuthGuard } from './modules/auth/guards/jwt-auth.guard';
import { RolesGuard } from './modules/auth/guards/roles.guard';
import { DonationsModule } from './modules/donations/donations.module';
import { EventsModule } from './modules/events/events.module';
import { ContentModule } from './modules/content/content.module';
import { CommunicationsModule } from './modules/communications/communications.module';
import { ExpensesModule } from './modules/expenses/expenses.module';
import { FinanceModule } from './modules/finance/finance.module';
import { GovernanceModule } from './modules/governance/governance.module';
import { HealthModule } from './modules/health/health.module';
import { HomeModule } from './modules/home/home.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { TempleDevelopmentModule } from './modules/temple-development/temple-development.module';
import { TemplesModule } from './modules/temples/temples.module';
import { UsersModule } from './modules/users/users.module';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      load: configuration,
      envFilePath: resolveEnvFilePaths(),
      // Joi schema (Standard Schema): fail fast on missing/invalid variables.
      validationSchema,
    }),
    LoggerModule,
    // Traces, errors, logs and metrics to NestJS Observe. Disabled unless both
    // keys are set (`npx @nestjs/observe link`), and always in tests.
    ObserveModule.forRootAsync({
      inject: [appConfig.KEY],
      useFactory: (app: AppConfig) => ({
        enabled:
          Boolean(app.observe.appKey && app.observe.appSecret) && !app.isTest,
        appKey: app.observe.appKey,
        appSecret: app.observe.appSecret,
        serviceId: 'sanatan-teertham-backend',
        http: {
          ignore: [{ method: 'GET', path: /\/health\/(live|ready)$/ }],
          getUserId: (req: AppRequest) => req.user?.id ?? '',
        },
      }),
    }),
    // In-memory counters: correct for one instance. For several instances,
    // plug a shared store (e.g. Redis) into `storage` — see README.
    ThrottlerModule.forRootAsync({
      inject: [appConfig.KEY],
      useFactory: (app: AppConfig) => ({
        throttlers: [
          {
            name: 'default',
            ttl: app.throttle.ttlMs,
            limit: app.throttle.limit,
          },
        ],
      }),
    }),
    DatabaseModule,
    AuditModule,
    MediaModule,
    HealthModule,
    AccessControlModule,
    UsersModule,
    AuthModule,
    TemplesModule,
    TempleDevelopmentModule,
    GovernanceModule,
    PaymentsModule,
    DonationsModule,
    ExpensesModule,
    FinanceModule,
    EventsModule,
    ContentModule,
    HomeModule,
    CommunicationsModule,
  ],
  providers: [
    // Global guards run in this order.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useExisting: JwtAuthGuard },
    { provide: APP_GUARD, useExisting: RolesGuard },
    { provide: APP_GUARD, useExisting: PermissionsGuard },
    { provide: APP_PIPE, useFactory: createValidationPipe },
    {
      provide: APP_FILTER,
      inject: [appConfig.KEY],
      useFactory: (app: AppConfig) =>
        new AllExceptionsFilter({ exposeDebugInfo: app.isDevelopment }),
    },
    // Interceptors wrap in order: the request context is opened first, then
    // the envelope is applied outermost.
    { provide: APP_INTERCEPTOR, useClass: RequestContextInterceptor },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    {
      provide: APP_INTERCEPTOR,
      inject: [appConfig.KEY, Reflector],
      useFactory: (app: AppConfig, reflector: Reflector) =>
        new TimeoutInterceptor(app.requestTimeoutMs, reflector),
    },
  ],
})
export class AppModule {}
