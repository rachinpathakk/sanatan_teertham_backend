import Joi from 'joi';

import { Environment } from '../common/enums/environment.enum';
import { isValidTimeZone } from '../common/utils/date.util';

const DURATION_PATTERN = /^\d+(ms|s|m|h|d)$/;

/**
 * Validates every environment variable at startup. The application refuses to
 * boot when a mandatory variable is missing or malformed (fail fast), so a bad
 * deployment surfaces immediately instead of on the first request.
 */
export const validationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid(...Object.values(Environment))
    .default(Environment.Development),

  // Application
  APP_NAME: Joi.string().default('Sanatan Teertham API'),
  PORT: Joi.number().port().default(3000),
  API_PREFIX: Joi.string()
    .pattern(/^[a-z0-9-]+$/)
    .default('api'),
  API_DEFAULT_VERSION: Joi.string().pattern(/^\d+$/).default('1'),
  CORS_ORIGINS: Joi.when('NODE_ENV', {
    is: Environment.Production,
    // Separate schemas per branch: in production an empty value is an error.
    then: Joi.string()
      .required()
      .custom((value: string, helpers) =>
        value.split(',').some((origin) => origin.trim() === '*')
          ? helpers.error('any.invalid')
          : value,
      )
      .messages({
        'any.invalid': 'CORS_ORIGINS must not contain "*" in production',
        'string.empty': 'CORS_ORIGINS is required in production',
      }),
    otherwise: Joi.string().allow('').default(''),
  }),
  BODY_LIMIT: Joi.string()
    .pattern(/^\d+(b|kb|mb)$/i)
    .default('1mb'),
  REQUEST_TIMEOUT_MS: Joi.number().integer().min(1000).default(30000),
  TRUST_PROXY: Joi.boolean().default(false),
  THROTTLE_TTL_MS: Joi.number().integer().min(1000).default(60000),
  THROTTLE_LIMIT: Joi.number().integer().min(1).default(100),
  AUTH_THROTTLE_TTL_MS: Joi.number().integer().min(1000).default(60000),
  AUTH_THROTTLE_LIMIT: Joi.number().integer().min(1).default(10),
  AUTH_PUBLIC_REGISTRATION_ENABLED: Joi.boolean().default(false),
  PUBLIC_FORM_THROTTLE_TTL_MS: Joi.number().integer().min(1000).default(60000),
  PUBLIC_FORM_THROTTLE_LIMIT: Joi.number().integer().min(1).default(10),
  SWAGGER_ENABLED: Joi.boolean().when('NODE_ENV', {
    is: Environment.Production,
    then: Joi.boolean().default(false),
    otherwise: Joi.boolean().default(true),
  }),
  SWAGGER_PATH: Joi.string().default('docs'),
  SHUTDOWN_TIMEOUT_MS: Joi.number().integer().min(0).default(10000),

  // Database
  DATABASE_HOST: Joi.string().hostname().required(),
  DATABASE_PORT: Joi.number().port().default(5432),
  DATABASE_NAME: Joi.string()
    .required()
    .when('NODE_ENV', {
      // Guard rail: tests truncate tables, so they may only ever touch a
      // database whose name clearly marks it as disposable.
      is: Environment.Test,
      then: Joi.string()
        .pattern(/_test$/)
        .messages({
          'string.pattern.base':
            'DATABASE_NAME must end with "_test" when NODE_ENV=test',
        }),
    }),
  DATABASE_USERNAME: Joi.string().required(),
  DATABASE_PASSWORD: Joi.string().required(),
  DATABASE_SSL: Joi.boolean().default(false),
  DATABASE_SSL_REJECT_UNAUTHORIZED: Joi.boolean().default(true),
  DATABASE_POOL_MAX: Joi.number().integer().min(1).default(10),
  DATABASE_POOL_MIN: Joi.number().integer().min(0).default(0),
  DATABASE_POOL_ACQUIRE_MS: Joi.number().integer().min(1000).default(30000),
  DATABASE_POOL_IDLE_MS: Joi.number().integer().min(1000).default(10000),
  DATABASE_CONNECT_TIMEOUT_MS: Joi.number().integer().min(1000).default(10000),
  DATABASE_STATEMENT_TIMEOUT_MS: Joi.number().integer().min(0).default(30000),
  DATABASE_RETRY_ATTEMPTS: Joi.number().integer().min(0).default(5),
  DATABASE_RETRY_DELAY_MS: Joi.number().integer().min(100).default(3000),
  DATABASE_LOGGING: Joi.boolean()
    .default(false)
    .when('NODE_ENV', {
      // SQL text can include bound values (e.g. hashes, personal data).
      is: Environment.Production,
      then: Joi.boolean().valid(false).messages({
        'any.only': 'DATABASE_LOGGING must be false in production',
      }),
    }),

  // JWT
  JWT_ACCESS_SECRET: Joi.string().min(32).required(),
  JWT_ACCESS_EXPIRATION: Joi.string().pattern(DURATION_PATTERN).default('15m'),
  JWT_REFRESH_SECRET: Joi.string()
    .min(32)
    .required()
    .invalid(Joi.ref('JWT_ACCESS_SECRET'))
    .messages({
      'any.invalid': 'JWT_REFRESH_SECRET must differ from JWT_ACCESS_SECRET',
    }),
  JWT_REFRESH_EXPIRATION: Joi.string().pattern(DURATION_PATTERN).default('7d'),
  JWT_ISSUER: Joi.string().default('sanatan-teertham-api'),
  JWT_AUDIENCE: Joi.string().default('sanatan-teertham-clients'),

  // Logging
  LOG_LEVEL: Joi.string()
    .valid('fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent')
    .default('info'),
  LOG_PRETTY: Joi.boolean().when('NODE_ENV', {
    is: Environment.Development,
    then: Joi.boolean().default(true),
    otherwise: Joi.boolean().default(false),
  }),
  LOG_FILE_ENABLED: Joi.boolean().default(false),
  LOG_FILE_DIR: Joi.string().default('logs'),
  LOG_FILE_FREQUENCY: Joi.string().valid('daily', 'hourly').default('daily'),
  LOG_FILE_MAX_SIZE: Joi.string()
    .pattern(/^\d+[kmg]$/i)
    .default('20m'),
  LOG_FILE_RETENTION_COUNT: Joi.number().integer().min(1).default(14),

  // NestJS Observe (optional; telemetry is disabled when keys are absent)
  OBSERVE_APP_KEY: Joi.string().allow('').optional(),
  OBSERVE_APP_SECRET: Joi.string().allow('').optional(),

  // Organisation (finance, numbering, reporting)
  ORG_TIMEZONE: Joi.string()
    .default('Asia/Kolkata')
    .custom((value: string, helpers) =>
      isValidTimeZone(value) ? value : helpers.error('any.invalid'),
    )
    .messages({ 'any.invalid': 'ORG_TIMEZONE must be an IANA time zone' }),
  ORG_CURRENCY: Joi.string()
    .pattern(/^[A-Z]{3}$/)
    .default('INR'),

  // File storage
  STORAGE_DRIVER: Joi.when('NODE_ENV', {
    is: Environment.Test,
    then: Joi.string().valid('local', 's3', 'memory').default('memory'),
    // In-memory files vanish on restart: tests only.
    otherwise: Joi.string().valid('local', 's3').default('local'),
  }),
  STORAGE_LOCAL_ROOT: Joi.string().default('storage'),
  STORAGE_PUBLIC_BASE_URL: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .allow('')
    .optional(),
  STORAGE_S3_REGION: Joi.string().allow('').optional(),
  STORAGE_S3_ENDPOINT: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .allow('')
    .optional(),
  STORAGE_S3_FORCE_PATH_STYLE: Joi.boolean().default(false),
  STORAGE_S3_PUBLIC_BUCKET: Joi.when('STORAGE_DRIVER', {
    is: 's3',
    then: Joi.string().required(),
    otherwise: Joi.string().allow('').optional(),
  }),
  STORAGE_S3_PRIVATE_BUCKET: Joi.when('STORAGE_DRIVER', {
    is: 's3',
    then: Joi.string()
      .required()
      .invalid(Joi.ref('STORAGE_S3_PUBLIC_BUCKET'))
      .messages({
        'any.invalid':
          'STORAGE_S3_PRIVATE_BUCKET must differ from STORAGE_S3_PUBLIC_BUCKET',
      }),
    otherwise: Joi.string().allow('').optional(),
  }),
  // Optional: without them the AWS_* variables / instance role are used.
  STORAGE_S3_ACCESS_KEY_ID: Joi.string().allow('').optional(),
  STORAGE_S3_SECRET_ACCESS_KEY: Joi.string().allow('').optional(),

  // Payments (Razorpay). Optional: online payments are disabled until set.
  RAZORPAY_KEY_ID: Joi.string().allow('').optional(),
  RAZORPAY_KEY_SECRET: Joi.when('RAZORPAY_KEY_ID', {
    // .required(): an absent key id must not match (Joi schemas accept undefined).
    is: Joi.string().min(1).required(),
    then: Joi.string().required().messages({
      'any.required': 'RAZORPAY_KEY_SECRET is required with RAZORPAY_KEY_ID',
    }),
    otherwise: Joi.string().allow('').optional(),
  }),
  RAZORPAY_WEBHOOK_SECRET: Joi.string().allow('').optional(),
  // Overridable so tests can point at a local fake; production requires HTTPS.
  RAZORPAY_API_BASE_URL: Joi.when('NODE_ENV', {
    is: 'production',
    then: Joi.string().uri({ scheme: ['https'] }),
    otherwise: Joi.string().uri({ scheme: ['https', 'http'] }),
  }).default('https://api.razorpay.com/v1'),
  PAYMENT_GATEWAY_TIMEOUT_MS: Joi.number().integer().min(1000).default(10000),
  EVENT_REGISTRATION_HOLD_MINUTES: Joi.number()
    .integer()
    .min(5)
    .max(1440)
    .default(30),
})
  // The whole process environment is validated: ignore unrelated OS variables
  // (PATH, HOME, …) and report every problem at once, not just the first.
  .unknown(true)
  .prefs({ abortEarly: false });
