import {
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';

import { RequestContext } from '../context/request-context';
import type { AppRequest } from '../../shared/types/request.types';

const MAX_USER_AGENT_LENGTH = 255;

/**
 * Runs the rest of the request (pipes, upload handling, the handler and
 * everything it awaits) inside a RequestContext built from the request:
 * request id, client IP, user agent and, after the guards, the user.
 *
 * requestIdMiddleware opens a context too, but Node's async context can be
 * lost across stream callbacks (body parsing, multipart uploads). Re-entering
 * it here, after the guards, makes the audit trail's request data reliable.
 */
@Injectable()
export class RequestContextInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }
    const request = context.switchToHttp().getRequest<AppRequest>();
    const userAgent = request.headers['user-agent'];
    const store = {
      requestId: request.id,
      ipAddress: request.ip,
      userAgent:
        typeof userAgent === 'string'
          ? userAgent.slice(0, MAX_USER_AGENT_LENGTH)
          : undefined,
      userId: request.user?.id,
      userEmail: request.user?.email,
    };
    return new Observable((subscriber) =>
      RequestContext.run(store, () => next.handle().subscribe(subscriber)),
    );
  }
}
