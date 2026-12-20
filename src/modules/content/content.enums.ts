/** STANDARD: About, Vision, History, …; HOME: the single homepage. */
export enum PageType {
  Standard = 'STANDARD',
  Home = 'HOME',
}

/** Average adult reading speed used for the public reading-time estimate. */
export const READING_WORDS_PER_MINUTE = 200;

/** Testimonial moderation. Only APPROVED, consented and published ones are public. */
export enum TestimonialModerationStatus {
  Pending = 'PENDING',
  Approved = 'APPROVED',
  Rejected = 'REJECTED',
}

/** The submitter's connection to the trust, if they chose to give one. */
export enum TestimonialContext {
  VisitorExperience = 'VISITOR_EXPERIENCE',
  Seva = 'SEVA',
  TempleActivities = 'TEMPLE_ACTIVITIES',
  MissionSupport = 'MISSION_SUPPORT',
  SpiritualReflection = 'SPIRITUAL_REFLECTION',
  Community = 'COMMUNITY',
  Other = 'OTHER',
}
