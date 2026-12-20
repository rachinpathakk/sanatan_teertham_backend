import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { delay, lastValueFrom, NEVER, of, throwError } from 'rxjs';

import { ErrorCode } from '../constants/error-codes';
import { RequestTimeout } from '../decorators/request-timeout.decorator';
import { AppException } from '../exceptions/app.exception';
import { TimeoutInterceptor } from './timeout.interceptor';

const context = {} as ExecutionContext;

describe('TimeoutInterceptor', () => {
  it('passes fast responses through', async () => {
    const handler: CallHandler = { handle: () => of('ok') };
    await expect(
      lastValueFrom(new TimeoutInterceptor(1000).intercept(context, handler)),
    ).resolves.toBe('ok');
  });

  it('fails slow responses with 408 REQUEST_TIMEOUT', async () => {
    const handler: CallHandler = { handle: () => NEVER };
    const error = await lastValueFrom(
      new TimeoutInterceptor(10).intercept(context, handler),
    ).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AppException);
    expect((error as AppException).getStatus()).toBe(408);
    expect((error as AppException).errorCode).toBe(ErrorCode.RequestTimeout);
  });

  it('re-throws other errors unchanged', async () => {
    const original = new Error('boom');
    const handler: CallHandler = { handle: () => throwError(() => original) };
    await expect(
      lastValueFrom(new TimeoutInterceptor(1000).intercept(context, handler)),
    ).rejects.toBe(original);
  });

  it('uses a longer limit set on the route with @RequestTimeout', async () => {
    class UploadController {
      @RequestTimeout(1000)
      upload(this: void): void {}
    }
    const routeContext = {
      getHandler: () => UploadController.prototype.upload,
      getClass: () => UploadController,
    } as unknown as ExecutionContext;
    const slow: CallHandler = { handle: () => of('stored').pipe(delay(50)) };

    await expect(
      lastValueFrom(
        new TimeoutInterceptor(10, new Reflector()).intercept(
          routeContext,
          slow,
        ),
      ),
    ).resolves.toBe('stored');
  });
});
