import { ParseUUIDPipe } from '@nestjs/common';

import { ValidationException } from '../exceptions/app.exception';

/**
 * ParseUUIDPipe that reports failures in the standard validation format:
 *
 *   @Get(':id') findOne(@Param('id', uuidParam('id')) id: string)
 */
export function uuidParam(field: string): ParseUUIDPipe {
  return new ParseUUIDPipe({
    version: '4',
    exceptionFactory: () =>
      new ValidationException([
        {
          field,
          message: `${field} must be a valid UUID`,
          constraint: 'isUuid',
        },
      ]),
  });
}
