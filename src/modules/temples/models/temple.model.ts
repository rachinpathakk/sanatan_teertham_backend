import type {
  CreationOptional,
  InferAttributes,
  InferCreationAttributes,
  NonAttribute,
} from 'sequelize';
import {
  BelongsTo,
  Column,
  CreatedAt,
  DataType,
  Default,
  ForeignKey,
  HasMany,
  Model,
  PrimaryKey,
  Table,
  UpdatedAt,
} from 'sequelize-typescript';

import { PublicationStatus } from '../../../common/enums/publication-status.enum';
import { Media } from '../../media/models/media.model';
import { LandParcel } from '../../temple-development/models/land-parcel.model';
import { LegacyProject } from '../../temple-development/models/legacy-project.model';
import { TempleComponent } from '../../temple-development/models/temple-component.model';
import { TempleDesignPrincipleLink } from '../../temple-development/models/temple-design-principle-link.model';
import { TempleMilestone } from '../../temple-development/models/temple-milestone.model';
import { TempleUpdate } from '../../temple-development/models/temple-update.model';
import { User } from '../../users/models/user.model';
import { DevelopmentStatus, OperationalStatus } from '../temples.enums';
import { TempleFacility } from './temple-facility.model';
import { TempleMedia } from './temple-media.model';
import { TemplePolicy } from './temple-policy.model';
import { TempleSchedule } from './temple-schedule.model';

/**
 * A temple through its whole life: from its registration, once the
 * trust owns its land, through construction to a temple that
 * receives visitors, and any later renovation. Two independent statuses:
 * `developmentStatus` (how far the building work is) and `operationalStatus`
 * (whether visitors can come, with the closure details). Its
 * milestones, progress updates, scope, design principles, media, budget and
 * expenses all belong to it.
 *
 * Public: name, place, statuses, closure details, the development plan (short
 * description, vision, mission, purpose, objectives, planned development) and
 * dates. Never public: internal notes and the development manager; the budget
 * only when `budgetPublic`.
 */
@Table({ tableName: 'temples', underscored: true, timestamps: true })
export class Temple extends Model<
  InferAttributes<Temple>,
  InferCreationAttributes<Temple>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  @Column({ type: DataType.STRING(200), allowNull: false })
  declare name: string;

  @Column({ type: DataType.STRING(200), allowNull: false })
  declare slug: string;

  @Column({ type: DataType.STRING(500), allowNull: true })
  declare shortDescription: CreationOptional<string | null>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare description: CreationOptional<string | null>;

  // --- location (optional) ---

  @Column({ type: DataType.STRING(255), allowNull: true })
  declare addressLine1: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(255), allowNull: true })
  declare addressLine2: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(100), allowNull: true })
  declare city: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(100), allowNull: true })
  declare district: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(100), allowNull: true })
  declare state: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(100), allowNull: true })
  declare country: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(20), allowNull: true })
  declare postalCode: CreationOptional<string | null>;

  /** DECIMAL(9,6), returned as a string by pg. */
  @Column({ type: DataType.DECIMAL(9, 6), allowNull: true })
  declare latitude: CreationOptional<string | null>;

  @Column({ type: DataType.DECIMAL(9, 6), allowNull: true })
  declare longitude: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(32), allowNull: true })
  declare contactPhone: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(254), allowNull: true })
  declare contactEmail: CreationOptional<string | null>;

  @ForeignKey(() => Media)
  @Column({ type: DataType.UUID, allowNull: true })
  declare mainImageMediaId: CreationOptional<string | null>;

  // --- statuses ---------------------------------------------------------------

  @Default(DevelopmentStatus.LandPurchased)
  @Column({ type: DataType.STRING(30), allowNull: false })
  declare developmentStatus: CreationOptional<DevelopmentStatus>;

  @Default(OperationalStatus.NotOpen)
  @Column({ type: DataType.STRING(30), allowNull: false })
  declare operationalStatus: CreationOptional<OperationalStatus>;

  /**
   * Public explanation of the current development status. Required for ON_HOLD
   * and UNDER_RENOVATION; replaced whenever the status changes.
   */
  @Column({ type: DataType.TEXT, allowNull: true })
  declare statusDescription: CreationOptional<string | null>;

  @Column({ type: DataType.DATEONLY, allowNull: true })
  declare statusEffectiveDate: CreationOptional<string | null>;

  /** When the hold, renovation or work is expected to end, if known. */
  @Column({ type: DataType.DATEONLY, allowNull: true })
  declare statusExpectedDate: CreationOptional<string | null>;

  /** Public. Only while TEMPORARILY_CLOSED or PERMANENTLY_CLOSED (CHECK constraint). */
  @Column({ type: DataType.TEXT, allowNull: true })
  declare closureReason: CreationOptional<string | null>;

  @Column({ type: DataType.DATEONLY, allowNull: true })
  declare closedSince: CreationOptional<string | null>;

  /** Only while TEMPORARILY_CLOSED (CHECK constraint). */
  @Column({ type: DataType.DATEONLY, allowNull: true })
  declare expectedReopeningDate: CreationOptional<string | null>;

  /**
   * The status before temples and projects were merged (PLANNED, ACTIVE, ...).
   * Kept for reference and the down migration; never written.
   */
  @Column({ type: DataType.STRING(30), allowNull: true })
  declare legacyStatus: CreationOptional<string | null>;

  /**
   * The development stage before the stages were simplified (PLANNED,
   * LAND_ACQUISITION, UNDER_CONSTRUCTION, ...). Kept for reference and the
   * down migration; never written or returned.
   */
  @Column({ type: DataType.STRING(30), allowNull: true })
  declare legacyDevelopmentStatus: CreationOptional<string | null>;

  // --- development plan ---------------------------------------------------------

  @Column({ type: DataType.TEXT, allowNull: true })
  declare vision: CreationOptional<string | null>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare mission: CreationOptional<string | null>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare purpose: CreationOptional<string | null>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare objectives: CreationOptional<string | null>;

  /** Planned development and construction details. */
  @Column({ type: DataType.TEXT, allowNull: true })
  declare developmentPlan: CreationOptional<string | null>;

  @Column({ type: DataType.DATEONLY, allowNull: true })
  declare plannedStartDate: CreationOptional<string | null>;

  @Column({ type: DataType.DATEONLY, allowNull: true })
  declare expectedCompletionDate: CreationOptional<string | null>;

  /** When the building work was completed (kept through later renovations). */
  @Column({ type: DataType.DATEONLY, allowNull: true })
  declare actualCompletionDate: CreationOptional<string | null>;

  @ForeignKey(() => User)
  @Column({ type: DataType.UUID, allowNull: true })
  declare developmentManagerId: CreationOptional<string | null>;

  /** Never public. */
  @Column({ type: DataType.TEXT, allowNull: true })
  declare internalNotes: CreationOptional<string | null>;

  @Default(0)
  @Column({ type: DataType.INTEGER, allowNull: false })
  declare displayOrder: CreationOptional<number>;

  // --- budget (changed only through PUT /admin/temples/:id/budget) ---------------

  /** An estimate recorded by earlier versions. Kept; never written or returned. */
  @Column({ type: DataType.DECIMAL(14, 2), allowNull: true })
  declare estimatedBudget: CreationOptional<string | null>;

  /** The budget the trust assigned (assignedBudget in the API). */
  @Column({ type: DataType.DECIMAL(14, 2), allowNull: true })
  declare approvedBudget: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(3), allowNull: true })
  declare budgetCurrency: CreationOptional<string | null>;

  @Column({ type: DataType.DATEONLY, allowNull: true })
  declare budgetApprovedOn: CreationOptional<string | null>;

  /** Shown publicly with the budget. */
  @Column({ type: DataType.TEXT, allowNull: true })
  declare budgetNotes: CreationOptional<string | null>;

  @Default(false)
  @Column({ type: DataType.BOOLEAN, allowNull: false })
  declare budgetPublic: CreationOptional<boolean>;

  /** Show assigned budget minus all spending publicly (with budgetPublic). */
  @Default(false)
  @Column({ type: DataType.BOOLEAN, allowNull: false })
  declare remainingBudgetPublic: CreationOptional<boolean>;

  /** Show the expenses marked isPublic on the temple's page. */
  @Default(false)
  @Column({ type: DataType.BOOLEAN, allowNull: false })
  declare expensesPublic: CreationOptional<boolean>;

  // --- publication and authorship -------------------------------------------------

  @Default(PublicationStatus.Published)
  @Column({ type: DataType.STRING(10), allowNull: false })
  declare publicationStatus: CreationOptional<PublicationStatus>;

  @Column({ type: DataType.DATE, allowNull: true })
  declare publishedAt: CreationOptional<Date | null>;

  /** Set on temples the merge migration created from a new-temple project. */
  @ForeignKey(() => LegacyProject)
  @Column({ type: DataType.UUID, allowNull: true })
  declare createdFromProjectId: CreationOptional<string | null>;

  @Column({ type: DataType.UUID, allowNull: true })
  declare createdBy: CreationOptional<string | null>;

  @Column({ type: DataType.UUID, allowNull: true })
  declare updatedBy: CreationOptional<string | null>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @UpdatedAt
  declare updatedAt: CreationOptional<Date>;

  @BelongsTo(() => Media, {
    foreignKey: 'mainImageMediaId',
    constraints: false,
  })
  declare mainImage?: NonAttribute<Media | null>;

  @BelongsTo(() => User, {
    foreignKey: 'developmentManagerId',
    constraints: false,
  })
  declare developmentManager?: NonAttribute<User | null>;

  @BelongsTo(() => LegacyProject, {
    foreignKey: 'createdFromProjectId',
    constraints: false,
  })
  declare createdFromProject?: NonAttribute<LegacyProject | null>;

  @HasMany(() => TempleFacility)
  declare templeFacilities?: NonAttribute<TempleFacility[]>;

  @HasMany(() => TemplePolicy)
  declare policies?: NonAttribute<TemplePolicy[]>;

  @HasMany(() => TempleSchedule)
  declare schedules?: NonAttribute<TempleSchedule[]>;

  @HasMany(() => TempleMedia)
  declare mediaItems?: NonAttribute<TempleMedia[]>;

  /** Historical records, not exposed by any API (see LandParcel). */
  @HasMany(() => LandParcel)
  declare landParcels?: NonAttribute<LandParcel[]>;

  @HasMany(() => TempleMilestone)
  declare milestones?: NonAttribute<TempleMilestone[]>;

  @HasMany(() => TempleUpdate)
  declare updates?: NonAttribute<TempleUpdate[]>;

  @HasMany(() => TempleComponent)
  declare components?: NonAttribute<TempleComponent[]>;

  @HasMany(() => TempleDesignPrincipleLink)
  declare designPrincipleLinks?: NonAttribute<TempleDesignPrincipleLink[]>;
}
