import { HttpStatus } from '@nestjs/common';
import {
  BaseError,
  ConnectionError,
  DatabaseError,
  ExclusionConstraintError,
  ForeignKeyConstraintError,
  OptimisticLockError,
  TimeoutError,
  UniqueConstraintError,
  ValidationError,
} from 'sequelize';

import { ErrorCode } from '../constants/error-codes';
import type { ApiErrorDetail } from '../interfaces/api-response.interface';

export interface MappedError {
  status: HttpStatus;
  errorCode: ErrorCode;
  message: string;
  errors: ApiErrorDetail[];
}

/** PostgreSQL SQLSTATE codes we translate (https://www.postgresql.org/docs/current/errcodes-appendix.html). */
const PG = {
  RESTRICT_VIOLATION: '23001',
  NOT_NULL_VIOLATION: '23502',
  CHECK_VIOLATION: '23514',
  INVALID_TEXT_REPRESENTATION: '22P02',
  STRING_DATA_RIGHT_TRUNCATION: '22001',
  NUMERIC_VALUE_OUT_OF_RANGE: '22003',
  INVALID_DATETIME_FORMAT: '22007',
  SERIALIZATION_FAILURE: '40001',
  DEADLOCK_DETECTED: '40P01',
  LOCK_NOT_AVAILABLE: '55P03',
  QUERY_CANCELED: '57014',
  TOO_MANY_CONNECTIONS: '53300',
  ADMIN_SHUTDOWN: '57P01',
  CANNOT_CONNECT_NOW: '57P03',
} as const;

function pgCode(error: DatabaseError): string | undefined {
  const parent = error.parent as { code?: string } | undefined;
  return parent?.code;
}

/**
 * Translates Sequelize / PostgreSQL errors into safe client-facing errors.
 *
 * Messages never contain SQL, values, constraint names or connection details.
 * Only column names are surfaced for constraint violations, which the client
 * already knows from the request it sent. The full error is logged separately.
 *
 * Returns `undefined` for anything that is not a Sequelize error.
 */
export function mapDatabaseError(error: unknown): MappedError | undefined {
  if (!(error instanceof BaseError)) {
    return undefined;
  }

  // Order matters: UniqueConstraintError extends ValidationError, and the
  // constraint errors extend DatabaseError.
  if (error instanceof UniqueConstraintError) {
    const fields = Object.keys(error.fields ?? {});
    return {
      status: HttpStatus.CONFLICT,
      errorCode: ErrorCode.UniqueConstraintViolation,
      message: 'A record with the same unique value already exists',
      errors: fields.map((field) => ({
        field,
        message: `${field} must be unique`,
        constraint: 'unique',
      })),
    };
  }

  if (error instanceof ValidationError) {
    return {
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      errorCode: ErrorCode.DatabaseValidationError,
      message: 'The data could not be saved because it is invalid',
      errors: error.errors.map((item) => ({
        field: item.path ?? undefined,
        message: item.message,
        constraint: item.validatorKey ?? undefined,
      })),
    };
  }

  if (error instanceof ForeignKeyConstraintError) {
    return {
      status: HttpStatus.CONFLICT,
      errorCode: ErrorCode.ForeignKeyViolation,
      message:
        'The operation references a record that does not exist or is still in use',
      errors: [],
    };
  }

  if (error instanceof ExclusionConstraintError) {
    return {
      status: HttpStatus.CONFLICT,
      errorCode: ErrorCode.Conflict,
      message: 'The operation conflicts with an existing record',
      errors: [],
    };
  }

  if (error instanceof OptimisticLockError) {
    return {
      status: HttpStatus.CONFLICT,
      errorCode: ErrorCode.ConcurrencyConflict,
      message: 'The record was modified by another request; please retry',
      errors: [],
    };
  }

  if (error instanceof ConnectionError) {
    return {
      status: HttpStatus.SERVICE_UNAVAILABLE,
      errorCode: ErrorCode.DatabaseUnavailable,
      message: 'The service is temporarily unavailable',
      errors: [],
    };
  }

  if (error instanceof TimeoutError) {
    return {
      status: HttpStatus.SERVICE_UNAVAILABLE,
      errorCode: ErrorCode.DatabaseTimeout,
      message: 'The service is temporarily unavailable',
      errors: [],
    };
  }

  if (error instanceof DatabaseError) {
    switch (pgCode(error)) {
      // Raised by the forbid_row_change() trigger: financial history and the
      // audit log cannot be deleted (or, for the audit log, changed).
      case PG.RESTRICT_VIOLATION:
        return {
          status: HttpStatus.CONFLICT,
          errorCode: ErrorCode.RecordImmutable,
          message:
            'This record is permanent history and cannot be deleted or changed',
          errors: [],
        };
      case PG.NOT_NULL_VIOLATION: {
        const column = (error.parent as { column?: string } | undefined)
          ?.column;
        return {
          status: HttpStatus.BAD_REQUEST,
          errorCode: ErrorCode.NotNullViolation,
          message: 'A required value is missing',
          errors: column
            ? [
                {
                  field: column,
                  message: `${column} is required`,
                  constraint: 'notNull',
                },
              ]
            : [],
        };
      }
      case PG.CHECK_VIOLATION:
        return {
          status: HttpStatus.BAD_REQUEST,
          errorCode: ErrorCode.CheckConstraintViolation,
          message: 'A value does not satisfy a data rule',
          errors: [],
        };
      case PG.INVALID_TEXT_REPRESENTATION:
      case PG.STRING_DATA_RIGHT_TRUNCATION:
      case PG.NUMERIC_VALUE_OUT_OF_RANGE:
      case PG.INVALID_DATETIME_FORMAT:
        return {
          status: HttpStatus.BAD_REQUEST,
          errorCode: ErrorCode.InvalidDataFormat,
          message: 'A value has an invalid format or is out of range',
          errors: [],
        };
      case PG.SERIALIZATION_FAILURE:
      case PG.DEADLOCK_DETECTED:
      case PG.LOCK_NOT_AVAILABLE:
        return {
          status: HttpStatus.CONFLICT,
          errorCode: ErrorCode.ConcurrencyConflict,
          message:
            'The request conflicted with a concurrent update; please retry',
          errors: [],
        };
      case PG.QUERY_CANCELED:
        return {
          status: HttpStatus.SERVICE_UNAVAILABLE,
          errorCode: ErrorCode.DatabaseTimeout,
          message: 'The service is temporarily unavailable',
          errors: [],
        };
      case PG.TOO_MANY_CONNECTIONS:
      case PG.ADMIN_SHUTDOWN:
      case PG.CANNOT_CONNECT_NOW:
        return {
          status: HttpStatus.SERVICE_UNAVAILABLE,
          errorCode: ErrorCode.DatabaseUnavailable,
          message: 'The service is temporarily unavailable',
          errors: [],
        };
    }
  }

  return {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    errorCode: ErrorCode.DatabaseError,
    message: 'Internal server error',
    errors: [],
  };
}
