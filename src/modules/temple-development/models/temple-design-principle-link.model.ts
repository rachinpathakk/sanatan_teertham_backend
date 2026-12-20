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

import { Temple } from '../../temples/models/temple.model';
import { LegacyProject } from './legacy-project.model';
import { TempleDesignPrinciple } from './temple-design-principle.model';

/** A design principle a temple's development follows, with notes on how it applies. */
@Table({
  tableName: 'temple_design_principle_links',
  underscored: true,
  timestamps: true,
})
export class TempleDesignPrincipleLink extends Model<
  InferAttributes<TempleDesignPrincipleLink>,
  InferCreationAttributes<TempleDesignPrincipleLink>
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

  @ForeignKey(() => TempleDesignPrinciple)
  @Column({ type: DataType.UUID, allowNull: false })
  declare designPrincipleId: string;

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

  @BelongsTo(() => TempleDesignPrinciple)
  declare designPrinciple?: NonAttribute<TempleDesignPrinciple>;
}
