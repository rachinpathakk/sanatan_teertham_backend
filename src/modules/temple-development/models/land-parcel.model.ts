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

import {
  LandUnit,
  LegalVerificationStatus,
  OwnershipStatus,
} from '../temple-development.enums';
import { Temple } from '../../temples/models/temple.model';
import { LegacyProject } from './legacy-project.model';

/**
 * HISTORICAL RECORDS ONLY. The trust buys land and does the legal work outside
 * this system, before a temple is registered here, so no endpoint reads or
 * writes these rows any more, and nothing of them is public. The table stays
 * because existing rows must not be lost and temple_media and the former
 * projects refer to it.
 */
@Table({ tableName: 'land_parcels', underscored: true, timestamps: true })
export class LandParcel extends Model<
  InferAttributes<LandParcel>,
  InferCreationAttributes<LandParcel>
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

  @Column({ type: DataType.STRING(100), allowNull: false })
  declare surveyNumber: string;

  /** DECIMAL(14,4), returned as a string by pg. */
  @Column({ type: DataType.DECIMAL(14, 4), allowNull: false })
  declare landArea: string;

  @Column({ type: DataType.STRING(20), allowNull: false })
  declare landUnit: LandUnit;

  @Column({ type: DataType.STRING(500), allowNull: false })
  declare address: string;

  @Column({ type: DataType.STRING(100), allowNull: true })
  declare city: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(100), allowNull: true })
  declare district: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(100), allowNull: true })
  declare state: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(20), allowNull: true })
  declare postalCode: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(100), allowNull: true })
  declare country: CreationOptional<string | null>;

  @Column({ type: DataType.DECIMAL(9, 6), allowNull: true })
  declare latitude: CreationOptional<string | null>;

  @Column({ type: DataType.DECIMAL(9, 6), allowNull: true })
  declare longitude: CreationOptional<string | null>;

  /** Purchase / registration date; only while ACQUIRED (CHECK constraint). */
  @Column({ type: DataType.DATEONLY, allowNull: true })
  declare acquiredOn: CreationOptional<string | null>;

  /** No longer used: no land record is public. */
  @Default(false)
  @Column({ type: DataType.BOOLEAN, allowNull: false })
  declare isPublic: CreationOptional<boolean>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare publicDescription: CreationOptional<string | null>;

  @Default(OwnershipStatus.Identified)
  @Column({ type: DataType.STRING(20), allowNull: false })
  declare ownershipStatus: CreationOptional<OwnershipStatus>;

  @Default(LegalVerificationStatus.NotStarted)
  @Column({ type: DataType.STRING(20), allowNull: false })
  declare legalVerificationStatus: CreationOptional<LegalVerificationStatus>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare documentReferences: CreationOptional<string | null>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare notes: CreationOptional<string | null>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @UpdatedAt
  declare updatedAt: CreationOptional<Date>;

  @BelongsTo(() => Temple)
  declare temple?: NonAttribute<Temple | null>;

  @BelongsTo(() => LegacyProject)
  declare legacyProject?: NonAttribute<LegacyProject | null>;
}
