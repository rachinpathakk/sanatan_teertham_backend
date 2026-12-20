import {
  StreamableFile,
  type CallHandler,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { lastValueFrom, of } from 'rxjs';

import {
  RESPONSE_MESSAGE_KEY,
  SKIP_RESPONSE_WRAP_KEY,
} from '../constants/app.constants';
import { PaginatedResult } from '../utils/pagination.util';
import { ResponseInterceptor } from './response.interceptor';

function createContext(
  options: { type?: string; statusCode?: number; headersSent?: boolean } = {},
): ExecutionContext {
  const handler = function handler(): void {};
  class TestController {}
  return {
    getType: () => options.type ?? 'http',
    getHandler: () => handler,
    getClass: () => TestController,
    switchToHttp: () => ({
      getRequest: () => ({ id: 'req-1', originalUrl: '/api/v1/things?page=1' }),
      getResponse: () => ({
        statusCode: options.statusCode ?? 200,
        headersSent: options.headersSent ?? false,
      }),
    }),
  } as unknown as ExecutionContext;
}

const handlerReturning = (value: unknown): CallHandler => ({
  handle: () => of(value),
});

describe('ResponseInterceptor', () => {
  let reflector: Reflector;
  let interceptor: ResponseInterceptor;

  beforeEach(() => {
    reflector = new Reflector();
    interceptor = new ResponseInterceptor(reflector);
  });

  it('wraps data in the success envelope', async () => {
    const result = await lastValueFrom(
      interceptor.intercept(
        createContext({ statusCode: 201 }),
        handlerReturning({ id: 1 }),
      ),
    );

    expect(result).toEqual({
      success: true,
      statusCode: 201,
      message: 'Request completed successfully',
      data: { id: 1 },
      timestamp: expect.any(String),
      path: '/api/v1/things?page=1',
      requestId: 'req-1',
    });
  });

  it('uses the @ResponseMessage() text', async () => {
    jest
      .spyOn(reflector, 'get')
      .mockImplementation((key) =>
        key === RESPONSE_MESSAGE_KEY ? 'Temple created' : undefined,
      );
    const result = await lastValueFrom(
      interceptor.intercept(createContext(), handlerReturning({})),
    );
    expect(result).toMatchObject({ message: 'Temple created' });
  });

  it('normalises undefined to null', async () => {
    const result = await lastValueFrom(
      interceptor.intercept(createContext(), handlerReturning(undefined)),
    );
    expect(result).toMatchObject({ data: null });
  });

  it('puts paginated items in data and pagination in meta', async () => {
    const page = PaginatedResult.of([{ id: 'a' }, { id: 'b' }], 5, 1, 2);
    const result = await lastValueFrom(
      interceptor.intercept(createContext(), handlerReturning(page)),
    );

    expect(result).toMatchObject({
      data: [{ id: 'a' }, { id: 'b' }],
      meta: {
        pagination: {
          page: 1,
          limit: 2,
          totalItems: 5,
          totalPages: 3,
          hasNextPage: true,
          hasPreviousPage: false,
        },
      },
    });
  });

  it('does not wrap when @SkipResponseWrap() is set', async () => {
    jest
      .spyOn(reflector, 'getAllAndOverride')
      .mockImplementation((key) => key === SKIP_RESPONSE_WRAP_KEY);
    const result = await lastValueFrom(
      interceptor.intercept(createContext(), handlerReturning('raw')),
    );
    expect(result).toBe('raw');
  });

  it('does not wrap streamed files', async () => {
    const file = new StreamableFile(Buffer.from('pdf'));
    const result = await lastValueFrom(
      interceptor.intercept(createContext(), handlerReturning(file)),
    );
    expect(result).toBe(file);
  });

  it('does not wrap when the handler already sent the response', async () => {
    const result = await lastValueFrom(
      interceptor.intercept(
        createContext({ headersSent: true }),
        handlerReturning('x'),
      ),
    );
    expect(result).toBe('x');
  });

  it('ignores non-HTTP contexts', async () => {
    const result = await lastValueFrom(
      interceptor.intercept(
        createContext({ type: 'rpc' }),
        handlerReturning('msg'),
      ),
    );
    expect(result).toBe('msg');
  });
});
