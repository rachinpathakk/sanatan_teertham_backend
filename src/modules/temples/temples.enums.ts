/**
 * How far a temple's building work is. Independent of whether visitors can
 * come (OperationalStatus): an open temple can be UNDER_RENOVATION, and a
 * COMPLETED temple is not necessarily open.
 *
 * A temple is registered only after the trust has purchased its land and
 * finished the legal work, which it does outside this system. There is no
 * fixed order: an administrator sets whichever status is true now.
 */
export enum DevelopmentStatus {
  /** Land purchased and the temple registered; work has not started. */
  LandPurchased = 'LAND_PURCHASED',
  WorkStarted = 'WORK_STARTED',
  /** Work temporarily stopped. */
  OnHold = 'ON_HOLD',
  UnderRenovation = 'UNDER_RENOVATION',
  Completed = 'COMPLETED',
}

/** Whether visitors can come to the temple now. */
export enum OperationalStatus {
  NotOpen = 'NOT_OPEN',
  Open = 'OPEN',
  TemporarilyClosed = 'TEMPORARILY_CLOSED',
  PermanentlyClosed = 'PERMANENTLY_CLOSED',
}

/** Visitor statuses that carry a closure reason. */
export const CLOSED_STATUSES: readonly OperationalStatus[] = [
  OperationalStatus.TemporarilyClosed,
  OperationalStatus.PermanentlyClosed,
];

/** Statuses in which building work is still ahead or under way. */
export const UNDER_DEVELOPMENT_STATUSES: readonly DevelopmentStatus[] = [
  DevelopmentStatus.LandPurchased,
  DevelopmentStatus.WorkStarted,
  DevelopmentStatus.OnHold,
  DevelopmentStatus.UnderRenovation,
];

/** The public listing's filters. */
export enum TempleView {
  /** Building work ahead or under way (every status but COMPLETED). */
  UnderDevelopment = 'under-development',
  Completed = 'completed',
  /** Open for visitors now. */
  Open = 'open',
  TemporarilyClosed = 'temporarily-closed',
}

/**
 * The old public grouping, kept as an alias of TempleView for links and
 * clients that still send ?phase=: upcoming = under-development.
 * @deprecated Use TempleView.
 */
export enum TemplePhase {
  Upcoming = 'upcoming',
  Completed = 'completed',
}

/**
 * GALLERY is the only type in use: every photo and video of a temple is in one
 * gallery. The others remain on records of earlier versions, which are kept
 * and never returned.
 */
export enum TempleMediaType {
  Gallery = 'GALLERY',
  Before = 'BEFORE',
  After = 'AFTER',
  Progress = 'PROGRESS',
  Land = 'LAND',
  Document = 'DOCUMENT',
}

/** Development statuses that must be explained to visitors. */
export const STATUSES_NEEDING_A_REASON: readonly DevelopmentStatus[] = [
  DevelopmentStatus.OnHold,
  DevelopmentStatus.UnderRenovation,
];

export enum FacilityCategory {
  Spiritual = 'SPIRITUAL',
  Education = 'EDUCATION',
  Wellness = 'WELLNESS',
  Community = 'COMMUNITY',
  AnimalCare = 'ANIMAL_CARE',
  Nature = 'NATURE',
  Accommodation = 'ACCOMMODATION',
  Infrastructure = 'INFRASTRUCTURE',
}

export enum FacilityAvailability {
  Planned = 'PLANNED',
  UnderDevelopment = 'UNDER_DEVELOPMENT',
  Active = 'ACTIVE',
  Unavailable = 'UNAVAILABLE',
}

export enum PolicyCategory {
  MobilePhone = 'MOBILE_PHONE',
  DressCode = 'DRESS_CODE',
  Conduct = 'CONDUCT',
  Cleanliness = 'CLEANLINESS',
  Darshan = 'DARSHAN',
  SeparateArrangements = 'SEPARATE_ARRANGEMENTS',
  Photography = 'PHOTOGRAPHY',
  AnimalAndPondCare = 'ANIMAL_AND_POND_CARE',
  Safety = 'SAFETY',
  VisitorGuidelines = 'VISITOR_GUIDELINES',
  Other = 'OTHER',
}

export enum PolicyStatus {
  Active = 'ACTIVE',
  Inactive = 'INACTIVE',
}

export enum ActivityType {
  Bhajan = 'BHAJAN',
  KnowledgeSession = 'KNOWLEDGE_SESSION',
  ReligiousGathering = 'RELIGIOUS_GATHERING',
  Yoga = 'YOGA',
  Meditation = 'MEDITATION',
  Discourse = 'DISCOURSE',
  Education = 'EDUCATION',
  Other = 'OTHER',
}

export enum RecurrenceType {
  Daily = 'DAILY',
  Weekly = 'WEEKLY',
}

export enum ScheduleStatus {
  Active = 'ACTIVE',
  Inactive = 'INACTIVE',
}
