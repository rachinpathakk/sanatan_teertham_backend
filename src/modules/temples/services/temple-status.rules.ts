import { ruleViolation } from '../../temple-development/temple-development.rules';
import {
  CLOSED_STATUSES,
  DevelopmentStatus,
  OperationalStatus,
  STATUSES_NEEDING_A_REASON,
} from '../temples.enums';

export interface ClosureInput {
  closureReason?: string;
  closedSince?: string;
  expectedReopeningDate?: string;
}

export interface ClosureFields {
  closureReason: string | null;
  closedSince: string | null;
  expectedReopeningDate: string | null;
}

/**
 * The closure details a visitor status carries, or 422:
 *   - TEMPORARILY_CLOSED and PERMANENTLY_CLOSED need a closure reason (it is
 *     shown publicly); closedSince is optional;
 *   - expectedReopeningDate is only for TEMPORARILY_CLOSED, and not before
 *     closedSince;
 *   - NOT_OPEN and OPEN carry none (they are cleared).
 */
export function closureFields(
  status: OperationalStatus,
  input: ClosureInput,
): ClosureFields {
  if (!CLOSED_STATUSES.includes(status)) {
    if (
      input.closureReason ||
      input.closedSince ||
      input.expectedReopeningDate
    ) {
      throw ruleViolation(
        'closureReason, closedSince and expectedReopeningDate apply only to a closed temple',
      );
    }
    return {
      closureReason: null,
      closedSince: null,
      expectedReopeningDate: null,
    };
  }
  if (!input.closureReason) {
    throw ruleViolation(
      `closureReason is required for ${status}: visitors are told why the temple is closed`,
    );
  }
  if (
    input.expectedReopeningDate &&
    status !== OperationalStatus.TemporarilyClosed
  ) {
    throw ruleViolation(
      'expectedReopeningDate applies only to TEMPORARILY_CLOSED',
    );
  }
  if (
    input.expectedReopeningDate &&
    input.closedSince &&
    input.expectedReopeningDate < input.closedSince
  ) {
    throw ruleViolation('expectedReopeningDate must not be before closedSince');
  }
  return {
    closureReason: input.closureReason,
    closedSince: input.closedSince ?? null,
    expectedReopeningDate: input.expectedReopeningDate ?? null,
  };
}

export interface StatusExplanation {
  statusDescription: string | null;
  statusEffectiveDate: string | null;
  statusExpectedDate: string | null;
}

/**
 * The public explanation a development status carries, or 422:
 *   - ON_HOLD and UNDER_RENOVATION need a description and an effective date;
 *   - the effective date is not in the future;
 *   - the expected date is not before it, and makes no sense for COMPLETED.
 */
export function statusExplanation(
  status: DevelopmentStatus,
  input: {
    description?: string | null;
    effectiveDate?: string | null;
    expectedDate?: string | null;
  },
  today: string,
): StatusExplanation {
  const statusDescription = input.description || null;
  const statusEffectiveDate = input.effectiveDate ?? null;
  const statusExpectedDate = input.expectedDate ?? null;
  if (STATUSES_NEEDING_A_REASON.includes(status)) {
    if (!statusDescription)
      throw ruleViolation(
        `description is required for ${status}: visitors are told what is happening`,
      );
    if (!statusEffectiveDate)
      throw ruleViolation(`effectiveDate is required for ${status}`);
  }
  if (statusEffectiveDate && statusEffectiveDate > today)
    throw ruleViolation('effectiveDate cannot be in the future');
  if (statusExpectedDate && status === DevelopmentStatus.Completed)
    throw ruleViolation('expectedDate does not apply to COMPLETED');
  if (
    statusExpectedDate &&
    statusEffectiveDate &&
    statusExpectedDate < statusEffectiveDate
  )
    throw ruleViolation('expectedDate must not be before effectiveDate');
  return { statusDescription, statusEffectiveDate, statusExpectedDate };
}
