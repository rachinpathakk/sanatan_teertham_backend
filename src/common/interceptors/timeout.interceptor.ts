import {
  HttpStatus,
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import {
  catchError,
  throwError,
  timeout,
  TimeoutError,
  type Observable,
} from 'rxjs';

import { ErrorCode } from '../constants/error-codes';
import { REQUEST_TIMEOUT_KEY } from '../decorators/request-timeout.decorator';
import { AppException } from '../exceptions/app.exception';

/**
 * Fails a request with 408 once it runs longer than `timeoutMs`, so slow
 * handlers cannot hold connections forever. Note: this stops waiting for the
 * handler; it cannot cancel work already started (e.g. a running SQL query —
 * that is bounded separately by DATABASE_STATEMENT_TIMEOUT_MS).
 * A route can set its own limit with @RequestTimeout(ms) (needs `reflector`).
 */
@Injectable()
export class TimeoutInterceptor implements NestInterceptor {
  constructor(
    private readonly timeoutMs: number,
    private readonly reflector?: Reflector,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      timeout(
        this.reflector?.getAllAndOverride<number>(REQUEST_TIMEOUT_KEY, [
          context.getHandler(),
          context.getClass(),
        ]) ?? this.timeoutMs,
      ),
      catchError((error: unknown) =>
        throwError(() =>
          error instanceof TimeoutError
            ? new AppException(
                HttpStatus.REQUEST_TIMEOUT,
                ErrorCode.RequestTimeout,
                'Request timed out',
              )
            : error,
        ),
      ),
    );
  }
}
