import {
  BadRequestException,
  HttpStatus,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  type ArgumentsHost,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import {
  ConnectionRefusedError,
  ForeignKeyConstraintError,
  UniqueConstraintError,
} from 'sequelize';

import { ErrorCode } from '../constants/error-codes';
import { AppException, ValidationException } from '../exceptions/app.exception';
import type { ApiErrorResponse } from '../interfaces/api-response.interface';
import { AllExceptionsFilter } from './all-exceptions.filter';

interface MockResponse {
  status: jest.Mock;
  json: jest.Mock;
  end: jest.Mock;
  headersSent: boolean;
}

function createHost(type: 'http' | 'rpc' = 'http') {
  const response: MockResponse = {
    status: jest.fn().mockReturnThis(),
    json: jest.fn(),
    end: jest.fn(),
    headersSent: false,
  };
  const request = {
    id: 'req-123',
    method: 'POST',
    url: '/api/v1/users',
    originalUrl: '/api/v1/users',
    user: { id: 'user-1' },
  };
  const host = {
    getType: () => type,
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response,
    }),
  } as unknown as ArgumentsHost;
  return { host, response };
}

function run(
  exception: unknown,
  exposeDebugInfo = false,
): { body: ApiErrorResponse; status: number } {
  const { host, response } = createHost();
  new AllExceptionsFilter({ exposeDebugInfo }).catch(exception, host);
  return {
    status: response.status.mock.calls[0][0] as number,
    body: response.json.mock.calls[0][0] as ApiErrorResponse,
  };
}

describe('AllExceptionsFilter', () => {
  let errorSpy: jest.SpyInstance;
  let debugSpy: jest.SpyInstance;

  beforeEach(() => {
    errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    debugSpy = jest.spyOn(Logger.prototype, 'debug').mockImplementation();
  });

  afterEach(() => jest.restoreAllMocks());

  it('produces the standard error envelope', () => {
    const { status, body } = run(new NotFoundException('Temple not found'));

    expect(status).toBe(404);
    expect(body).toEqual({
      success: false,
      statusCode: 404,
      message: 'Temple not found',
      errorCode: ErrorCode.NotFound,
      errors: [],
      path: '/api/v1/users',
      timestamp: expect.any(String),
      requestId: 'req-123',
    });
    expect(new Date(body.timestamp).toISOString()).toBe(body.timestamp);
  });

  it('keeps the error code and details of an AppException', () => {
    const { status, body } = run(
      new ValidationException([
        {
          field: 'email',
          message: 'email must be an email',
          constraint: 'isEmail',
        },
      ]),
    );

    expect(status).toBe(400);
    expect(body.errorCode).toBe(ErrorCode.ValidationError);
    expect(body.errors).toEqual([
      {
        field: 'email',
        message: 'email must be an email',
        constraint: 'isEmail',
      },
    ]);
  });

  it('maps array messages from built-in pipes to validation errors', () => {
    const { body } = run(
      new BadRequestException([
        'name must be a string',
        'age must be a number',
      ]),
    );

    expect(body.errorCode).toBe(ErrorCode.ValidationError);
    expect(body.message).toBe('Validation failed');
    expect(body.errors).toHaveLength(2);
  });

  it('maps rate limiting to 429 RATE_LIMIT_EXCEEDED', () => {
    const { status, body } = run(new ThrottlerException());
    expect(status).toBe(429);
    expect(body.errorCode).toBe(ErrorCode.RateLimitExceeded);
  });

  it('maps a unique constraint violation to 409 without leaking values', () => {
    const error = new UniqueConstraintError({
      // The mapper reads only `fields`; the offending value must not leak.
      errors: [],
      fields: { email: 'secret@example.com' },
    });

    const { status, body } = run(error);

    expect(status).toBe(409);
    expect(body.errorCode).toBe(ErrorCode.UniqueConstraintViolation);
    expect(body.errors).toEqual([
      { field: 'email', message: 'email must be unique', constraint: 'unique' },
    ]);
    expect(JSON.stringify(body)).not.toContain('secret@example.com');
  });

  it('maps a foreign key violation to 409', () => {
    const parent = Object.assign(
      new Error('insert or update on table "x" violates foreign key'),
      {
        sql: 'INSERT INTO x ...',
      },
    );
    const { status, body } = run(new ForeignKeyConstraintError({ parent }));

    expect(status).toBe(409);
    expect(body.errorCode).toBe(ErrorCode.ForeignKeyViolation);
    expect(JSON.stringify(body)).not.toContain('INSERT');
  });

  it('maps a database connection failure to 503', () => {
    const { status, body } = run(
      new ConnectionRefusedError(
        new Error('connect ECONNREFUSED 10.0.0.5:5432'),
      ),
    );

    expect(status).toBe(503);
    expect(body.errorCode).toBe(ErrorCode.DatabaseUnavailable);
    expect(JSON.stringify(body)).not.toContain('10.0.0.5');
  });

  it('hides details of unknown errors and logs them at error level', () => {
    const { status, body } = run(
      new TypeError('Cannot read properties of undefined (reading "secret")'),
    );

    expect(status).toBe(500);
    expect(body.errorCode).toBe(ErrorCode.InternalServerError);
    expect(body.message).toBe('Internal server error');
    expect(body.debug).toBeUndefined();
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });

  it('handles non-Error throwables', () => {
    const { status, body } = run('a string was thrown');
    expect(status).toBe(500);
    expect(body.message).toBe('Internal server error');
  });

  it('replaces messages of 5xx HttpExceptions except 503', () => {
    expect(
      run(new InternalServerErrorException('db password is wrong')).body
        .message,
    ).toBe('Internal server error');
    expect(
      run(new ServiceUnavailableException('Maintenance window')).body.message,
    ).toBe('Maintenance window');
  });

  it('maps body-parser style errors (status + type) to their 4xx status', () => {
    const error = Object.assign(new Error('Unexpected token'), {
      status: 400,
      type: 'entity.parse.failed',
      expose: true,
    });
    const { status, body } = run(error);

    expect(status).toBe(400);
    expect(body.message).toBe('Malformed request body');
  });

  it('includes debug info only for 5xx and only when enabled', () => {
    expect(run(new Error('boom'), true).body.debug).toEqual({
      name: 'Error',
      stack: expect.any(String),
    });
    expect(run(new Error('boom'), false).body.debug).toBeUndefined();
    expect(run(new NotFoundException(), true).body.debug).toBeUndefined();
  });

  it('logs client errors at debug level only, once', () => {
    run(new AppException(HttpStatus.CONFLICT, ErrorCode.Conflict, 'Conflict'));
    expect(errorSpy).not.toHaveBeenCalled();
    expect(debugSpy).toHaveBeenCalledTimes(1);
  });

  it('does not write a body when headers were already sent', () => {
    const { host, response } = createHost();
    response.headersSent = true;

    new AllExceptionsFilter().catch(new Error('stream broke'), host);

    expect(response.json).not.toHaveBeenCalled();
    expect(response.end).toHaveBeenCalled();
  });

  it('does not try to write an HTTP response for non-HTTP contexts', () => {
    const { host, response } = createHost('rpc');
    new AllExceptionsFilter().catch(new Error('rpc failure'), host);
    expect(response.json).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalled();
  });
});
