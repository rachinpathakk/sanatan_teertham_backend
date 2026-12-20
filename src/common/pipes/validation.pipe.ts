import { ValidationPipe, type ValidationError } from '@nestjs/common';

import { ValidationException } from '../exceptions/app.exception';
import type { ApiErrorDetail } from '../interfaces/api-response.interface';

/**
 * Flattens class-validator's nested error tree into one entry per failed
 * constraint, with dotted paths for nested objects (`address.city`) and array
 * items (`items.0.name`).
 */
export function flattenValidationErrors(
  errors: ValidationError[],
  parentPath = '',
): ApiErrorDetail[] {
  return errors.flatMap((error) => {
    const field = parentPath
      ? `${parentPath}.${error.property}`
      : error.property;
    const own = Object.entries(error.constraints ?? {}).map(
      ([constraint, message]) => ({
        field,
        message,
        constraint,
      }),
    );
    return [...own, ...flattenValidationErrors(error.children ?? [], field)];
  });
}

/**
 * The application-wide ValidationPipe:
 *   - whitelist + forbidNonWhitelisted: unknown properties are rejected, which
 *     prevents mass assignment (e.g. a client sending `role: 'ADMIN'`).
 *   - transform: payloads become DTO class instances.
 *   - enableImplicitConversion is OFF: query/route strings are converted only
 *     where a DTO says so with @Type(() => Number), so nothing is coerced by
 *     accident.
 */
export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: { enableImplicitConversion: false },
    stopAtFirstError: false,
    validationError: { target: false, value: false },
    exceptionFactory: (errors) =>
      new ValidationException(flattenValidationErrors(errors)),
  });
}
