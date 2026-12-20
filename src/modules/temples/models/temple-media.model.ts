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
import { LandParcel } from '../../temple-development/models/land-parcel.model';
import { TempleMilestone } from '../../temple-development/models/temple-milestone.model';
import { TempleMediaType } from '../temples.enums';
import { Temple } from './temple.model';
import { TempleFacility } from './temple-facility.model';
import { TemplePolicy } from './temple-policy.model';

/**
 * One photo or video in a temple's gallery, shown on the temple itself, on one
 * facility or on one visitor rule. The file lives in the media library. Shown
 * publicly only when `isPublic`.
 *
 * Rows with another mediaType (documents, extra copies of a photo) or a land
 * parcel are records of earlier versions: kept, and never returned.
 */
@Table({ tableName: 'temple_media', underscored: true, timestamps: true })
export class TempleMedia extends Model<
  InferAttributes<TempleMedia>,
  InferCreationAttributes<TempleMedia>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  @ForeignKey(() => Temple)
  @Column({ type: DataType.UUID, allowNull: false })
  declare templeId: string;

  @ForeignKey(() => TempleFacility)
  @Column({ type: DataType.UUID, allowNull: true })
  declare templeFacilityId: CreationOptional<string | null>;

  @ForeignKey(() => TemplePolicy)
  @Column({ type: DataType.UUID, allowNull: true })
  declare templePolicyId: CreationOptional<string | null>;

  @ForeignKey(() => Media)
  @Column({ type: DataType.UUID, allowNull: false })
  declare mediaId: string;

  /** The milestone a photo was filed under by earlier versions. */
  @ForeignKey(() => TempleMilestone)
  @Column({ type: DataType.UUID, allowNull: true })
  declare milestoneId: CreationOptional<string | null>;

  @ForeignKey(() => LandParcel)
  @Column({ type: DataType.UUID, allowNull: true })
  declare landParcelId: CreationOptional<string | null>;

  @Default(TempleMediaType.Gallery)
  @Column({ type: DataType.STRING(15), allowNull: false })
  declare mediaType: CreationOptional<TempleMediaType>;

  /** BEFORE, AFTER, PROGRESS or LAND before there was one gallery; never written. */
  @Column({ type: DataType.STRING(15), allowNull: true })
  declare legacyMediaType: CreationOptional<string | null>;

  @Default(true)
  @Column({ type: DataType.BOOLEAN, allowNull: false })
  declare isPublic: CreationOptional<boolean>;

  /** The project media item this was copied from when temples and projects were merged. */
  @Column({ type: DataType.UUID, allowNull: true })
  declare legacyProjectMediaId: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(300), allowNull: true })
  declare caption: CreationOptional<string | null>;

  @Default(0)
  @Column({ type: DataType.INTEGER, allowNull: false })
  declare displayOrder: CreationOptional<number>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @UpdatedAt
  declare updatedAt: CreationOptional<Date>;

  @BelongsTo(() => Temple)
  declare temple?: NonAttribute<Temple>;

  @BelongsTo(() => TempleFacility)
  declare templeFacility?: NonAttribute<TempleFacility | null>;

  @BelongsTo(() => TemplePolicy)
  declare templePolicy?: NonAttribute<TemplePolicy | null>;

  @BelongsTo(() => TempleMilestone)
  declare milestone?: NonAttribute<TempleMilestone | null>;

  @BelongsTo(() => LandParcel)
  declare landParcel?: NonAttribute<LandParcel | null>;

  @BelongsTo(() => Media)
  declare media?: NonAttribute<Media>;
}
