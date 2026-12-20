import { ErrorCode } from '../../common/constants/error-codes';
import { ComplaintStatus } from './communications.enums';
import {
  assertComplaintTransition,
  COMPLAINT_TRANSITIONS,
  isFinalComplaintStatus,
  phoneDigits,
} from './communications.rules';

describe('complaint workflow', () => {
  it('allows the normal path and reopening a RESOLVED complaint', () => {
    expect(() =>
      assertComplaintTransition(
        ComplaintStatus.Submitted,
        ComplaintStatus.UnderReview,
      ),
    ).not.toThrow();
    expect(() =>
      assertComplaintTransition(
        ComplaintStatus.UnderReview,
        ComplaintStatus.InProgress,
      ),
    ).not.toThrow();
    expect(() =>
      assertComplaintTransition(
        ComplaintStatus.InProgress,
        ComplaintStatus.Resolved,
      ),
    ).not.toThrow();
    expect(() =>
      assertComplaintTransition(
        ComplaintStatus.Resolved,
        ComplaintStatus.InProgress,
      ),
    ).not.toThrow();
    expect(() =>
      assertComplaintTransition(
        ComplaintStatus.Resolved,
        ComplaintStatus.Closed,
      ),
    ).not.toThrow();
  });

  it('treats CLOSED and REJECTED as terminal', () => {
    expect(COMPLAINT_TRANSITIONS[ComplaintStatus.Closed]).toHaveLength(0);
    expect(COMPLAINT_TRANSITIONS[ComplaintStatus.Rejected]).toHaveLength(0);
    expect(() =>
      assertComplaintTransition(
        ComplaintStatus.Closed,
        ComplaintStatus.InProgress,
      ),
    ).toThrow(
      expect.objectContaining({ errorCode: ErrorCode.InvalidStateTransition }),
    );
  });

  it('never moves back to SUBMITTED', () => {
    for (const from of Object.values(ComplaintStatus)) {
      expect(COMPLAINT_TRANSITIONS[from]).not.toContain(
        ComplaintStatus.Submitted,
      );
    }
  });

  it('knows which statuses are final', () => {
    expect(isFinalComplaintStatus(ComplaintStatus.Resolved)).toBe(true);
    expect(isFinalComplaintStatus(ComplaintStatus.Rejected)).toBe(true);
    expect(isFinalComplaintStatus(ComplaintStatus.InProgress)).toBe(false);
  });
});

describe('phoneDigits', () => {
  it('compares phone numbers by digits only', () => {
    expect(phoneDigits('+91 98765-43210')).toBe(phoneDigits('+919876543210'));
    expect(phoneDigits(null)).toBe('');
  });
});
