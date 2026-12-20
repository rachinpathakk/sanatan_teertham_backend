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
  Model,
  PrimaryKey,
  Table,
  UpdatedAt,
} from 'sequelize-typescript';

import { Media } from '../../media/models/media.model';
import { Temple } from '../../temples/models/temple.model';
import { User } from '../../users/models/user.model';
import {
  LegacyProjectStatus,
  LegacyProjectType,
} from '../temple-development.enums';

/**
 * A temple development project from before temples and projects were merged
 * (migration 20261214000018). Read-only history: its land, milestones,
 * updates, scope, design principles, media and expenses now belong to its
 * temple (each row keeps legacy_project_id). A project that had no temple and
 * was not a new-temple project stays unmerged until an administrator attaches
 * it to the right temple.
 */
@Table({ tableName: 'projects', underscored: true, timestamps: true })
export class LegacyProject extends Model<
  InferAttributes<LegacyProject>,
  InferCreationAttributes<LegacyProject>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  @ForeignKey(() => Temple)
  @Column({ type: DataType.UUID, allowNull: true })
  declare templeId: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(200), allowNull: false })
  declare name: string;

  @Column({ type: DataType.STRING(200), allowNull: false })
  declare slug: string;

  @Column({ type: DataType.STRING(500), allowNull: true })
  declare shortDescription: CreationOptional<string | null>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare description: CreationOptional<string | null>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare vision: CreationOptional<string | null>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare mission: CreationOptional<string | null>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare purpose: CreationOptional<string | null>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare objectives: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(500), allowNull: true })
  declare addressLine: CreationOptional<string | null>;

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

  @ForeignKey(() => Media)
  @Column({ type: DataType.UUID, allowNull: true })
  declare coverImageMediaId: CreationOptional<string | null>;

  @Default(0)
  @Column({ type: DataType.INTEGER, allowNull: false })
  declare displayOrder: CreationOptional<number>;

  /** DECIMAL(14,2) strings. */
  @Column({ type: DataType.DECIMAL(14, 2), allowNull: true })
  declare estimatedBudget: CreationOptional<string | null>;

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

  @Column({ type: DataType.STRING(30), allowNull: false })
  declare projectType: LegacyProjectType;

  @Column({ type: DataType.STRING(30), allowNull: false })
  declare status: LegacyProjectStatus;

  @Column({ type: DataType.DATEONLY, allowNull: true })
  declare plannedStartDate: CreationOptional<string | null>;

  @Column({ type: DataType.DATEONLY, allowNull: true })
  declare expectedCompletionDate: CreationOptional<string | null>;

  /** Set only in COMPLETED or MAINTENANCE (CHECK constraint). */
  @Column({ type: DataType.DATEONLY, allowNull: true })
  declare actualCompletionDate: CreationOptional<string | null>;

  @ForeignKey(() => User)
  @Column({ type: DataType.UUID, allowNull: true })
  declare projectManagerId: CreationOptional<string | null>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare internalNotes: CreationOptional<string | null>;

  @Default('DRAFT')
  @Column({ type: DataType.STRING(10), allowNull: false })
  declare publicationStatus: CreationOptional<string>;

  @Column({ type: DataType.DATE, allowNull: true })
  declare publishedAt: CreationOptional<Date | null>;

  @Column({ type: DataType.UUID, allowNull: true })
  declare createdBy: CreationOptional<string | null>;

  @Column({ type: DataType.UUID, allowNull: true })
  declare updatedBy: CreationOptional<string | null>;

  /** When the project was merged into its temple; null while it still needs a temple. */
  @Column({ type: DataType.DATE, allowNull: true })
  declare mergedIntoTempleAt: CreationOptional<Date | null>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare mergeNote: CreationOptional<string | null>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @UpdatedAt
  declare updatedAt: CreationOptional<Date>;

  @BelongsTo(() => Temple)
  declare temple?: NonAttribute<Temple | null>;

  @BelongsTo(() => Media, { foreignKey: 'coverImageMediaId', as: 'coverImage' })
  declare coverImage?: NonAttribute<Media | null>;

  @BelongsTo(() => User, { foreignKey: 'projectManagerId', constraints: false })
  declare projectManager?: NonAttribute<User | null>;
}
