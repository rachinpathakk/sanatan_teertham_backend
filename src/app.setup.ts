import { VersioningType } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';

import { REQUEST_ID_HEADER } from './common/constants/app.constants';
import { requestIdMiddleware } from './common/middleware/request-id.middleware';
import type { AppConfig } from './config/app.config';


export function configureApp(
  app: NestExpressApplication,
  config: AppConfig,
): void {
  // First: every later middleware and log line can rely on req.id.
  app.use(requestIdMiddleware);

  if (config.trustProxy) {
    // Needed behind a load balancer for correct client IPs (rate limiting).
    app.set('trust proxy', 1);
  }

  app.useBodyParser('json', { limit: config.bodyLimit });
  app.useBodyParser('urlencoded', { limit: config.bodyLimit, extended: false });

  app.use(helmet());

  app.enableCors({
    // Explicit allow-list only. Empty list = no cross-origin browser access.
    origin: config.corsOrigins.length > 0 ? config.corsOrigins : false,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', REQUEST_ID_HEADER],
    exposedHeaders: [REQUEST_ID_HEADER],
    maxAge: 600,
  });

  app.setGlobalPrefix(config.apiPrefix);
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: config.defaultVersion,
  });

  // Lets Nest close the HTTP server, DB pool etc. on SIGTERM/SIGINT.
  app.enableShutdownHooks();

  if (config.swagger.enabled) {
    setupSwagger(app, config);
  }
}

export function setupSwagger(
  app: NestExpressApplication,
  config: AppConfig,
): void {
  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle(config.name)
      .setDescription(
        'REST API for Sanatan Teertham. Every response uses a standard envelope: ' +
          '`{ success, statusCode, message, data, ... }` on success and ' +
          '`{ success: false, statusCode, message, errorCode, errors, ... }` on failure. ' +
          'Every response carries an `X-Request-Id` header for support and log correlation.',
      )
      .setVersion(`v${config.defaultVersion}`)
      .addBearerAuth(
        { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        'access-token',
      )
      .build(),
  );

  SwaggerModule.setup(
    `${config.apiPrefix}/${config.swagger.path}`,
    app,
    document,
    {
      jsonDocumentUrl: `${config.apiPrefix}/${config.swagger.path}/json`,
      swaggerOptions: { persistAuthorization: config.isDevelopment },
    },
  );
}
