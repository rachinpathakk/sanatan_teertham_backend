/*
 * Enumerations of a temple's development records: milestones, progress
 * updates, scope and design principles. The temple's own development stage,
 * visitor status and media types are in temples.enums.ts.
 */

/** The type a legacy project had (history only; see LegacyProject). */
export enum LegacyProjectType {
  NewTemple = 'NEW_TEMPLE',
  LegalDocumentation = 'LEGAL_DOCUMENTATION',
  TempleExpansion = 'TEMPLE_EXPANSION',
  Infrastructure = 'INFRASTRUCTURE',
  TempleRenovation = 'TEMPLE_RENOVATION',
  FacilityDevelopment = 'FACILITY_DEVELOPMENT',
  LandAcquisition = 'LAND_ACQUISITION',
  Maintenance = 'MAINTENANCE',
  Other = 'OTHER',
}

/** The status a legacy project had (history only; see LegacyProject). */
export enum LegacyProjectStatus {
  Planning = 'PLANNING',
  LandIdentification = 'LAND_IDENTIFICATION',
  LegalDueDiligence = 'LEGAL_DUE_DILIGENCE',
  LandAcquired = 'LAND_ACQUIRED',
  Permissions = 'PERMISSIONS',
  Construction = 'CONSTRUCTION',
  Completed = 'COMPLETED',
  Maintenance = 'MAINTENANCE',
  OnHold = 'ON_HOLD',
  Cancelled = 'CANCELLED',
}

/** Historical land records only (see LandParcel). */
export enum LandUnit {
  SquareFeet = 'SQUARE_FEET',
  SquareMetre = 'SQUARE_METRE',
  Acre = 'ACRE',
  Hectare = 'HECTARE',
  Cent = 'CENT',
  Guntha = 'GUNTHA',
  Bigha = 'BIGHA',
}

/** Historical land records only (see LandParcel). */
export enum OwnershipStatus {
  Identified = 'IDENTIFIED',
  UnderNegotiation = 'UNDER_NEGOTIATION',
  AgreementSigned = 'AGREEMENT_SIGNED',
  Acquired = 'ACQUIRED',
  Dropped = 'DROPPED',
}

/** Historical land records only (see LandParcel). */
export enum LegalVerificationStatus {
  NotStarted = 'NOT_STARTED',
  InProgress = 'IN_PROGRESS',
  Verified = 'VERIFIED',
  IssuesFound = 'ISSUES_FOUND',
}

export enum MilestoneStatus {
  /** Not started yet. */
  Pending = 'PENDING',
  OnHold = 'ON_HOLD',
  InProgress = 'IN_PROGRESS',
  Completed = 'COMPLETED',
  Delayed = 'DELAYED',
  Cancelled = 'CANCELLED',
}

export enum TempleUpdateCategory {
  /** Retired: kept for existing updates, not accepted for new ones. */
  LandUpdate = 'LAND_UPDATE',
  DocumentationUpdate = 'DOCUMENTATION_UPDATE',
  ConstructionUpdate = 'CONSTRUCTION_UPDATE',
  RenovationUpdate = 'RENOVATION_UPDATE',
  FinancialUpdate = 'FINANCIAL_UPDATE',
  FacilityUpdate = 'FACILITY_UPDATE',
  GeneralUpdate = 'GENERAL_UPDATE',
}

/** The categories that can be chosen: every one but the retired LAND_UPDATE. */
export const TEMPLE_UPDATE_INPUT_CATEGORIES: readonly TempleUpdateCategory[] =
  Object.values(TempleUpdateCategory).filter(
    (category) => category !== TempleUpdateCategory.LandUpdate,
  );

/** What a planned piece of a temple's development scope is. */
export enum TempleComponentCategory {
  TempleStructure = 'TEMPLE_STRUCTURE',
  Facility = 'FACILITY',
  SpiritualActivity = 'SPIRITUAL_ACTIVITY',
  CommunityActivity = 'COMMUNITY_ACTIVITY',
  EducationalActivity = 'EDUCATIONAL_ACTIVITY',
  CulturalActivity = 'CULTURAL_ACTIVITY',
  Infrastructure = 'INFRASTRUCTURE',
  Other = 'OTHER',
}

export enum TempleComponentStatus {
  Planned = 'PLANNED',
  InProgress = 'IN_PROGRESS',
  Completed = 'COMPLETED',
  OnHold = 'ON_HOLD',
  Cancelled = 'CANCELLED',
}

export enum DesignPrincipleStatus {
  Active = 'ACTIVE',
  Inactive = 'INACTIVE',
}
