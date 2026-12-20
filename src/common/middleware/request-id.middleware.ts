import { randomUUID } from 'node:crypto';

import type { NextFunction, Request, Response } from 'express';

import { REQUEST_ID_HEADER } from '../constants/app.constants';
import { RequestContext } from '../context/request-context';

/** Accept caller-supplied ids only if they are short and log-safe. */
const SAFE_REQUEST_ID = /^[A-Za-z0-9._:-]{8,128}$/;

const MAX_USER_AGENT_LENGTH = 255;

export function resolveRequestId(
  incoming: string | string[] | undefined,
): string {
  const candidate = Array.isArray(incoming) ? incoming[0] : incoming;
  return candidate && SAFE_REQUEST_ID.test(candidate)
    ? candidate
    : randomUUID();
}

/**
 * Assigns a correlation id to every request, before anything else runs:
 *   - reuses a well-formed incoming `X-Request-Id` (from a gateway or another
 *     service), otherwise generates a UUID;
 *   - exposes it as `req.id` (used by pino-http, the response envelope and the
 *     exception filter) and echoes it in the `X-Request-Id` response header;
 *   - opens the RequestContext (request id, client IP, user agent) for the
 *     rest of the request, which the audit trail reads.
 *
 * Registered with `app.use()` in configureApp() so it precedes all Nest
 * middleware, guards and the HTTP logger.
 */
export function requestIdMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const requestId = resolveRequestId(req.headers[REQUEST_ID_HEADER]);
  (req as Request & { id: string }).id = requestId;
  // Normalise the header too, so downstream consumers (e.g. NestJS Observe
  // trace ids) see the same value.
  req.headers[REQUEST_ID_HEADER] = requestId;
  res.setHeader(REQUEST_ID_HEADER, requestId);

  const userAgent = req.headers['user-agent'];
  RequestContext.run(
    {
      requestId,
      ipAddress: req.ip,
      userAgent:
        typeof userAgent === 'string'
          ? userAgent.slice(0, MAX_USER_AGENT_LENGTH)
          : undefined,
    },
    () => next(),
  );
}
