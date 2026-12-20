import {
  Injectable,
  StreamableFile,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { map, type Observable } from 'rxjs';

import {
  DEFAULT_SUCCESS_MESSAGE,
  RESPONSE_MESSAGE_KEY,
  SKIP_RESPONSE_WRAP_KEY,
} from '../constants/app.constants';
import type { ApiSuccessResponse } from '../interfaces/api-response.interface';
import { PaginatedResult } from '../utils/pagination.util';
import type { AppRequest } from '../../shared/types/request.types';

/**
 * Wraps every successful HTTP response in the standard envelope:
 * { success, statusCode, message, data, meta?, timestamp, path, requestId }.
 *
 * Not wrapped: non-HTTP contexts, StreamableFile results, handlers or
 * controllers marked with @SkipResponseWrap(), and responses the handler
 * already sent itself via @Res().
 */
@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const skip = this.reflector.getAllAndOverride<boolean>(
      SKIP_RESPONSE_WRAP_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (skip) {
      return next.handle();
    }

    const http = context.switchToHttp();
    const request = http.getRequest<AppRequest>();
    const response = http.getResponse<Response>();
    const message =
      this.reflector.get<string>(RESPONSE_MESSAGE_KEY, context.getHandler()) ??
      DEFAULT_SUCCESS_MESSAGE;

    return next.handle().pipe(
      map((body: unknown) => {
        if (body instanceof StreamableFile || response.headersSent) {
          return body;
        }

        const envelope: ApiSuccessResponse = {
          success: true,
          statusCode: response.statusCode,
          message,
          data: body ?? null,
          timestamp: new Date().toISOString(),
          path: request.originalUrl,
          requestId: request.id,
        };

        if (body instanceof PaginatedResult) {
          envelope.data = body.items;
          envelope.meta = { pagination: body.pagination };
        }

        return envelope;
      }),
    );
  }
}
