export enum InquiryStatus {
  New = 'NEW',
  InProgress = 'IN_PROGRESS',
  Responded = 'RESPONDED',
  Closed = 'CLOSED',
}

export enum ComplaintCategory {
  Cleanliness = 'CLEANLINESS',
  Conduct = 'CONDUCT',
  Facilities = 'FACILITIES',
  Darshan = 'DARSHAN',
  Events = 'EVENTS',
  Donations = 'DONATIONS',
  Staff = 'STAFF',
  Safety = 'SAFETY',
  Other = 'OTHER',
}

export enum ComplaintStatus {
  Submitted = 'SUBMITTED',
  UnderReview = 'UNDER_REVIEW',
  InProgress = 'IN_PROGRESS',
  Resolved = 'RESOLVED',
  Closed = 'CLOSED',
  Rejected = 'REJECTED',
}

/** Final complaint statuses: they need resolution notes. */
export const FINAL_COMPLAINT_STATUSES: readonly ComplaintStatus[] = [
  ComplaintStatus.Resolved,
  ComplaintStatus.Closed,
  ComplaintStatus.Rejected,
];
