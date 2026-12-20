import { HttpException, HttpStatus } from '@nestjs/common';

import { ErrorCode } from '../constants/error-codes';
import type { ApiErrorDetail } from '../interfaces/api-response.interface';

export interface AppExceptionOptions {
  errors?: ApiErrorDetail[];
  cause?: unknown;
}

/**
 * Base class for every exception the application throws on purpose. It carries
 * a stable `errorCode` that AllExceptionsFilter copies into the response.
 *
 * Throw a subclass (or AppException directly) from services; never build
 * error responses by hand in controllers.
 */
export class AppException extends HttpException {
  /** Narrows Nest's optional `errorCode` to a required application code. */
  declare readonly errorCode: ErrorCode;
  readonly errors: ApiErrorDetail[];

  constructor(
    status: HttpStatus,
    errorCode: ErrorCode,
    message: string,
    options: AppExceptionOptions = {},
  ) {
    super({ message, errorCode, errors: options.errors ?? [] }, status, {
      cause: options.cause,
      errorCode,
    });
    this.errors = options.errors ?? [];
  }
}

export class ValidationException extends AppException {
  constructor(errors: ApiErrorDetail[], message = 'Validation failed') {
    super(HttpStatus.BAD_REQUEST, ErrorCode.ValidationError, message, {
      errors,
    });
  }
}

export class ResourceNotFoundException extends AppException {
  constructor(message = 'Resource not found', errorCode = ErrorCode.NotFound) {
    super(HttpStatus.NOT_FOUND, errorCode, message);
  }
}

export class ResourceConflictException extends AppException {
  constructor(
    message = 'Resource already exists',
    errorCode = ErrorCode.Conflict,
  ) {
    super(HttpStatus.CONFLICT, errorCode, message);
  }
}

export class AuthenticationException extends AppException {
  constructor(
    message = 'Authentication required',
    errorCode = ErrorCode.Unauthorized,
  ) {
    super(HttpStatus.UNAUTHORIZED, errorCode, message);
  }
}

export class AuthorizationException extends AppException {
  constructor(
    message = 'You do not have permission to perform this action',
    errorCode = ErrorCode.Forbidden,
  ) {
    super(HttpStatus.FORBIDDEN, errorCode, message);
  }
}
