import { HttpStatus } from '@nestjs/common';

import { ErrorCode } from '../../common/constants/error-codes';
import { AppException } from '../../common/exceptions/app.exception';
export function ruleViolation(message: string): AppException {
  return new AppException(
    HttpStatus.UNPROCESSABLE_ENTITY,
    ErrorCode.BusinessRuleViolation,
    message,
  );
}

/** 422 when a `YYYY-MM-DD` date is after `today`. */
export function assertNotInFuture(
  date: string | null | undefined,
  today: string,
  field: string,
): void {
  if (date && date > today) {
    throw ruleViolation(`${field} cannot be in the future`);
  }
}

/** 422 when `end` is before `start` (both `YYYY-MM-DD`). */
export function assertDateOrder(
  start: string | null | undefined,
  end: string | null | undefined,
  startField = 'plannedStartDate',
  endField = 'expectedCompletionDate',
): void {
  if (start && end && end < start) {
    throw ruleViolation(`${endField} must not be before ${startField}`);
  }
}
