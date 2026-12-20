import { Injectable, type PipeTransform } from '@nestjs/common';

import { ResourceNotFoundException } from '../exceptions/app.exception';
import { SLUG_MAX_LENGTH, SLUG_PATTERN } from '../utils/slug.util';

/**
 * Validates a `:slug` route parameter. A malformed slug cannot match any
 * record, so it is answered with 404 rather than a validation error.
 */
@Injectable()
export class SlugParamPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (
      typeof value !== 'string' ||
      value.length > SLUG_MAX_LENGTH ||
      !SLUG_PATTERN.test(value)
    ) {
      throw new ResourceNotFoundException();
    }
    return value;
  }
}
