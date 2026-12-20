import { HttpStatus } from '@nestjs/common';
import {
  DatabaseError,
  OptimisticLockError,
  TimeoutError,
  ValidationError,
  ValidationErrorItem,
} from 'sequelize';

import { ErrorCode } from '../constants/error-codes';
import { mapDatabaseError } from './database-error.mapper';

function pgError(
  code: string,
  extra: Record<string, unknown> = {},
): DatabaseError {
  const parent = Object.assign(new Error(`pg error ${code}`), {
    code,
    sql: 'SELECT secret FROM t',
    ...extra,
  });
  return new DatabaseError(parent);
}

describe('mapDatabaseError', () => {
  it('ignores non-Sequelize errors', () => {
    expect(mapDatabaseError(new Error('x'))).toBeUndefined();
    expect(mapDatabaseError(null)).toBeUndefined();
  });

  it.each([
    ['23502', HttpStatus.BAD_REQUEST, ErrorCode.NotNullViolation],
    ['23514', HttpStatus.BAD_REQUEST, ErrorCode.CheckConstraintViolation],
    ['22P02', HttpStatus.BAD_REQUEST, ErrorCode.InvalidDataFormat],
    ['22001', HttpStatus.BAD_REQUEST, ErrorCode.InvalidDataFormat],
    ['40001', HttpStatus.CONFLICT, ErrorCode.ConcurrencyConflict],
    ['40P01', HttpStatus.CONFLICT, ErrorCode.ConcurrencyConflict],
    ['57014', HttpStatus.SERVICE_UNAVAILABLE, ErrorCode.DatabaseTimeout],
    ['53300', HttpStatus.SERVICE_UNAVAILABLE, ErrorCode.DatabaseUnavailable],
    ['XX000', HttpStatus.INTERNAL_SERVER_ERROR, ErrorCode.DatabaseError],
  ])('maps PostgreSQL code %s to %d %s', (code, status, errorCode) => {
    const mapped = mapDatabaseError(pgError(code));
    expect(mapped?.status).toBe(status);
    expect(mapped?.errorCode).toBe(errorCode);
    expect(mapped?.message).not.toContain('SELECT');
  });

  it('reports the column of a NOT NULL violation', () => {
    expect(
      mapDatabaseError(pgError('23502', { column: 'first_name' }))?.errors,
    ).toEqual([
      {
        field: 'first_name',
        message: 'first_name is required',
        constraint: 'notNull',
      },
    ]);
  });

  it('maps model validation errors to 422 with per-field details', () => {
    const error = new ValidationError('Validation error', [
      new ValidationErrorItem(
        'email is invalid',
        'validation error',
        'email',
        'x',
        undefined as never,
        'isEmail',
        'isEmail',
        [],
      ),
    ]);
    const mapped = mapDatabaseError(error);

    expect(mapped?.status).toBe(HttpStatus.UNPROCESSABLE_ENTITY);
    expect(mapped?.errors[0]).toMatchObject({
      field: 'email',
      message: 'email is invalid',
    });
  });

  it('maps optimistic locking and timeouts', () => {
    expect(
      mapDatabaseError(new OptimisticLockError({ message: 'stale' }))
        ?.errorCode,
    ).toBe(ErrorCode.ConcurrencyConflict);
    expect(
      mapDatabaseError(new TimeoutError(new Error('lock timeout') as never))
        ?.errorCode,
    ).toBe(ErrorCode.DatabaseTimeout);
  });
});
