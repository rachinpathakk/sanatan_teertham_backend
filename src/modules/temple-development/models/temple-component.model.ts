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
  TempleComponentCategory,
  TempleComponentStatus,
} from '../temple-development.enums';
import { Temple } from '../../temples/models/temple.model';
import { LegacyProject } from './legacy-project.model';

/** One planned piece of a temple's development scope (a structure, facility or activity). */
@Table({ tableName: 'temple_components', underscored: true, timestamps: true })
export class TempleComponent extends Model<
  InferAttributes<TempleComponent>,
  InferCreationAttributes<TempleComponent>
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

  @Column({ type: DataType.STRING(30), allowNull: false })
  declare category: TempleComponentCategory;

  @Default(TempleComponentStatus.Planned)
  @Column({ type: DataType.STRING(20), allowNull: false })
  declare status: CreationOptional<TempleComponentStatus>;

  @Default(0)
  @Column({ type: DataType.INTEGER, allowNull: false })
  declare displayOrder: CreationOptional<number>;

  @Default(true)
  @Column({ type: DataType.BOOLEAN, allowNull: false })
  declare isPublic: CreationOptional<boolean>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @UpdatedAt
  declare updatedAt: CreationOptional<Date>;

  @BelongsTo(() => Temple)
  declare temple?: NonAttribute<Temple | null>;

  @BelongsTo(() => LegacyProject)
  declare legacyProject?: NonAttribute<LegacyProject | null>;
}
