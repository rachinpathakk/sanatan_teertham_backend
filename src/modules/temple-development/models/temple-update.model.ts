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
import { TempleUpdateCategory } from '../temple-development.enums';
import { Temple } from '../../temples/models/temple.model';
import { LegacyProject } from './legacy-project.model';
import { TempleMilestone } from './temple-milestone.model';
import { TempleUpdateMedia } from './temple-update-media.model';

/** A progress report on a temple's development, public once created. */
@Table({ tableName: 'temple_updates', underscored: true, timestamps: true })
export class TempleUpdate extends Model<
  InferAttributes<TempleUpdate>,
  InferCreationAttributes<TempleUpdate>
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

  @Default(TempleUpdateCategory.GeneralUpdate)
  @Column({ type: DataType.STRING(30), allowNull: false })
  declare category: CreationOptional<TempleUpdateCategory>;

  /** The milestone this update reports on, if any (same temple). */
  @ForeignKey(() => TempleMilestone)
  @Column({ type: DataType.UUID, allowNull: true })
  declare milestoneId: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(200), allowNull: false })
  declare title: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare description: string;

  @Column({ type: DataType.DATEONLY, allowNull: false })
  declare updateDate: string;

  @Column({ type: DataType.SMALLINT, allowNull: true })
  declare progressPercentage: CreationOptional<number | null>;

  @Default(PublicationStatus.Published)
  @Column({ type: DataType.STRING(10), allowNull: false })
  declare publicationStatus: CreationOptional<PublicationStatus>;

  /** The status before drafts were removed; never written. */
  @Column({ type: DataType.STRING(10), allowNull: true })
  declare legacyStatus: CreationOptional<string | null>;

  @Column({ type: DataType.DATE, allowNull: true })
  declare publishedAt: CreationOptional<Date | null>;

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

  @BelongsTo(() => TempleMilestone)
  declare milestone?: NonAttribute<TempleMilestone | null>;

  @HasMany(() => TempleUpdateMedia)
  declare mediaItems?: NonAttribute<TempleUpdateMedia[]>;
}
