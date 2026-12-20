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

import { MilestoneStatus } from '../temple-development.enums';
import { Temple } from '../../temples/models/temple.model';
import { LegacyProject } from './legacy-project.model';

/** A step in a temple's development journey. COMPLETED requires the actual date (CHECK constraint). */
@Table({ tableName: 'temple_milestones', underscored: true, timestamps: true })
export class TempleMilestone extends Model<
  InferAttributes<TempleMilestone>,
  InferCreationAttributes<TempleMilestone>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  /** Null only on records of a legacy project not yet attached to a temple. */
  @ForeignKey(() => Temple)
  @Column({ type: DataType.UUID, allowNull: true })
  declare templeId: string | null;

  /** The legacy project this was recorded under before temples and projects were merged. */
  @ForeignKey(() => LegacyProject)
  @Column({ type: DataType.UUID, allowNull: true })
  declare legacyProjectId: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(200), allowNull: false })
  declare name: string;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare description: CreationOptional<string | null>;

  @Column({ type: DataType.DATEONLY, allowNull: true })
  declare plannedDate: CreationOptional<string | null>;

  @Column({ type: DataType.DATEONLY, allowNull: true })
  declare actualDate: CreationOptional<string | null>;

  @Default(MilestoneStatus.Pending)
  @Column({ type: DataType.STRING(20), allowNull: false })
  declare status: CreationOptional<MilestoneStatus>;

  @Default(0)
  @Column({ type: DataType.INTEGER, allowNull: false })
  declare displayOrder: CreationOptional<number>;

  /** 0-100, set by admins. Never derived from the development status. */
  @Column({ type: DataType.SMALLINT, allowNull: true })
  declare completionPercentage: CreationOptional<number | null>;

  @Default(true)
  @Column({ type: DataType.BOOLEAN, allowNull: false })
  declare isPublic: CreationOptional<boolean>;

  @Column({ type: DataType.UUID, allowNull: true })
  declare createdBy: CreationOptional<string | null>;

  @Column({ type: DataType.UUID, allowNull: true })
  declare updatedBy: CreationOptional<string | null>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @UpdatedAt
  declare updatedAt: CreationOptional<Date>;

  @BelongsTo(() => Temple)
  declare temple?: NonAttribute<Temple | null>;

  @BelongsTo(() => LegacyProject)
  declare legacyProject?: NonAttribute<LegacyProject | null>;
}
