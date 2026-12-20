import { SetMetadata } from '@nestjs/common';

export const REQUEST_TIMEOUT_KEY = 'requestTimeoutMs';

/**
 * Overrides the global request timeout (REQUEST_TIMEOUT_MS) for one route,
 * e.g. a large file upload that legitimately takes minutes.
 */
export const RequestTimeout = (ms: number): MethodDecorator & ClassDecorator =>
  SetMetadata(REQUEST_TIMEOUT_KEY, ms);
