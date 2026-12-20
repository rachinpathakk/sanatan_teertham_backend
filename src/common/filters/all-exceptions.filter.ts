import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import type { Response } from 'express';

import { ErrorCode } from '../constants/error-codes';
import { AppException } from '../exceptions/app.exception';
import type {
  ApiErrorDetail,
  ApiErrorResponse,
} from '../interfaces/api-response.interface';
import type { AppRequest } from '../../shared/types/request.types';
import { mapDatabaseError, type MappedError } from './database-error.mapper';

const STATUS_ERROR_CODES: Partial<Record<number, ErrorCode>> = {
  [HttpStatus.BAD_REQUEST]: ErrorCode.BadRequest,
  [HttpStatus.UNAUTHORIZED]: ErrorCode.Unauthorized,
  [HttpStatus.FORBIDDEN]: ErrorCode.Forbidden,
  [HttpStatus.NOT_FOUND]: ErrorCode.NotFound,
  [HttpStatus.METHOD_NOT_ALLOWED]: ErrorCode.MethodNotAllowed,
  [HttpStatus.REQUEST_TIMEOUT]: ErrorCode.RequestTimeout,
  [HttpStatus.CONFLICT]: ErrorCode.Conflict,
  [HttpStatus.PAYLOAD_TOO_LARGE]: ErrorCode.PayloadTooLarge,
  [HttpStatus.UNSUPPORTED_MEDIA_TYPE]: ErrorCode.UnsupportedMediaType,
  [HttpStatus.UNPROCESSABLE_ENTITY]: ErrorCode.ValidationError,
  [HttpStatus.TOO_MANY_REQUESTS]: ErrorCode.RateLimitExceeded,
  [HttpStatus.SERVICE_UNAVAILABLE]: ErrorCode.ServiceUnavailable,
};

const INTERNAL_ERROR_MESSAGE = 'Internal server error';

/** Errors raised by Express middleware such as body-parser (`entity.too.large`, …). */
interface HttpLikeError {
  status: number;
  expose?: boolean;
  type?: string;
  message: string;
}

function isHttpLikeError(error: unknown): error is HttpLikeError {
  if (typeof error !== 'object' || error === null) return false;
  const status = (error as { status?: unknown }).status;
  return typeof status === 'number' && status >= 400 && status < 600;
}

/**
 * The single place where errors become HTTP responses. Every error — thrown by
 * a controller, guard, pipe, interceptor, Sequelize or PostgreSQL — leaves the
 * API in the same shape (see ApiErrorResponse).
 *
 * Logging policy (each exception is logged exactly once, here):
 *   - 5xx: `error` level with the full error and stack, internal only.
 *   - 4xx: `debug` level. pino-http already logs the request with its status.
 * Services must therefore NOT log-and-rethrow; they just throw.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  constructor(
    private readonly options: { exposeDebugInfo: boolean } = {
      exposeDebugInfo: false,
    },
  ) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    if (host.getType() !== 'http') {
      // Only HTTP is served today. Surface anything else loudly rather than
      // silently writing to a non-existent response.
      this.logger.error({ err: exception }, 'Unhandled non-HTTP exception');
      return;
    }

    const ctx = host.switchToHttp();
    const request = ctx.getRequest<AppRequest>();
    const response = ctx.getResponse<Response>();

    const mapped = this.toMappedError(exception);
    const body: ApiErrorResponse = {
      success: false,
      statusCode: mapped.status,
      message: mapped.message,
      errorCode: mapped.errorCode,
      errors: mapped.errors,
      path: request.originalUrl ?? request.url,
      timestamp: new Date().toISOString(),
      requestId: request.id,
    };

    // Development aid for unexpected failures only (4xx stacks are noise).
    if (
      this.options.exposeDebugInfo &&
      mapped.status >= HttpStatus.INTERNAL_SERVER_ERROR &&
      exception instanceof Error
    ) {
      body.debug = { name: exception.name, stack: exception.stack };
    }

    this.log(exception, mapped, request);

    if (response.headersSent) {
      // The handler already started streaming; the best we can do is close.
      response.end();
      return;
    }

    response.status(mapped.status).json(body);
  }

  private toMappedError(exception: unknown): MappedError {
    if (exception instanceof AppException) {
      return {
        status: exception.getStatus(),
        errorCode: exception.errorCode,
        message: exception.message,
        errors: exception.errors,
      };
    }

    if (exception instanceof ThrottlerException) {
      return {
        status: HttpStatus.TOO_MANY_REQUESTS,
        errorCode: ErrorCode.RateLimitExceeded,
        message: 'Too many requests, please try again later',
        errors: [],
      };
    }

    if (exception instanceof HttpException) {
      return this.fromHttpException(exception);
    }

    const databaseError = mapDatabaseError(exception);
    if (databaseError) {
      return databaseError;
    }

    if (isHttpLikeError(exception) && exception.status < 500) {
      return {
        status: exception.status,
        errorCode: STATUS_ERROR_CODES[exception.status] ?? ErrorCode.BadRequest,
        message:
          exception.type === 'entity.parse.failed'
            ? 'Malformed request body'
            : exception.expose
              ? exception.message
              : 'Bad request',
        errors: [],
      };
    }

    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      errorCode: ErrorCode.InternalServerError,
      message: INTERNAL_ERROR_MESSAGE,
      errors: [],
    };
  }

  private fromHttpException(exception: HttpException): MappedError {
    const status = exception.getStatus();
    const payload = exception.getResponse();
    let message = exception.message;
    let errors: ApiErrorDetail[] = [];

    if (typeof payload === 'string') {
      message = payload;
    } else if (typeof payload === 'object' && payload !== null) {
      const raw = (payload as { message?: unknown }).message;
      if (Array.isArray(raw)) {
        // Shape produced by Nest's built-in pipes, e.g. ParseUUIDPipe.
        message = 'Validation failed';
        errors = raw.map((item) => ({ message: String(item) }));
      } else if (typeof raw === 'string') {
        message = raw;
      }
    }

    const isServerError = status >= HttpStatus.INTERNAL_SERVER_ERROR;
    return {
      status,
      errorCode:
        status === HttpStatus.BAD_REQUEST && errors.length > 0
          ? ErrorCode.ValidationError
          : (STATUS_ERROR_CODES[status] ??
            (isServerError
              ? ErrorCode.InternalServerError
              : ErrorCode.BadRequest)),
      // 5xx messages may describe internals; replace them unless deliberately
      // thrown as a 503 (which is designed to be client-facing).
      message:
        isServerError && status !== HttpStatus.SERVICE_UNAVAILABLE
          ? INTERNAL_ERROR_MESSAGE
          : message,
      errors,
    };
  }

  private log(
    exception: unknown,
    mapped: MappedError,
    request: AppRequest,
  ): void {
    const context = {
      requestId: request.id,
      method: request.method,
      path: request.originalUrl ?? request.url,
      statusCode: mapped.status,
      errorCode: mapped.errorCode,
      userId: request.user?.id,
    };

    if (mapped.status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(
        { ...context, err: exception },
        `Request failed: ${mapped.errorCode}`,
      );
    } else {
      this.logger.debug(
        { ...context },
        `Request rejected: ${mapped.errorCode}`,
      );
    }
  }
}
