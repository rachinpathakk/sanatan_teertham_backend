import { HttpStatus } from '@nestjs/common';

import { ErrorCode } from '../../common/constants/error-codes';
import { AppException } from '../../common/exceptions/app.exception';
import {
  ComplaintStatus,
  FINAL_COMPLAINT_STATUSES,
} from './communications.enums';

/**
 * Allowed complaint status changes. RESOLVED can be reopened (back to
 * IN_PROGRESS) or closed; CLOSED and REJECTED are terminal.
 */
export const COMPLAINT_TRANSITIONS: Record<
  ComplaintStatus,
  readonly ComplaintStatus[]
> = {
  [ComplaintStatus.Submitted]: [
    ComplaintStatus.UnderReview,
    ComplaintStatus.InProgress,
    ComplaintStatus.Resolved,
    ComplaintStatus.Closed,
    ComplaintStatus.Rejected,
  ],
  [ComplaintStatus.UnderReview]: [
    ComplaintStatus.InProgress,
    ComplaintStatus.Resolved,
    ComplaintStatus.Closed,
    ComplaintStatus.Rejected,
  ],
  [ComplaintStatus.InProgress]: [
    ComplaintStatus.UnderReview,
    ComplaintStatus.Resolved,
    ComplaintStatus.Closed,
    ComplaintStatus.Rejected,
  ],
  [ComplaintStatus.Resolved]: [
    ComplaintStatus.InProgress,
    ComplaintStatus.Closed,
  ],
  [ComplaintStatus.Closed]: [],
  [ComplaintStatus.Rejected]: [],
};

export function isFinalComplaintStatus(status: ComplaintStatus): boolean {
  return FINAL_COMPLAINT_STATUSES.includes(status);
}

/** 409 INVALID_STATE_TRANSITION unless `from -> to` is allowed. */
export function assertComplaintTransition(
  from: ComplaintStatus,
  to: ComplaintStatus,
): void {
  if (!COMPLAINT_TRANSITIONS[from].includes(to)) {
    throw new AppException(
      HttpStatus.CONFLICT,
      ErrorCode.InvalidStateTransition,
      `A complaint cannot move from ${from} to ${to}`,
    );
  }
}

/** Phone numbers compared by their digits only ("+91 98765-43210" = "+919876543210"). */
export function phoneDigits(phone: string | null | undefined): string {
  return (phone ?? '').replace(/\D/g, '');
}
