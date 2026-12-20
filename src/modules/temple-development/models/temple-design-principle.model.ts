import type {
  CreationOptional,
  InferAttributes,
  InferCreationAttributes,
} from 'sequelize';
import {
  Column,
  CreatedAt,
  DataType,
  Default,
  Model,
  PrimaryKey,
  Table,
  UpdatedAt,
} from 'sequelize-typescript';

import { DesignPrincipleStatus } from '../temple-development.enums';

/** One of the organisation's reusable temple design principles (seeded). */
@Table({
  tableName: 'temple_design_principles',
  underscored: true,
  timestamps: true,
})
export class TempleDesignPrinciple extends Model<
  InferAttributes<TempleDesignPrinciple>,
  InferCreationAttributes<TempleDesignPrinciple>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  @Column({ type: DataType.STRING(60), allowNull: false })
  declare code: string;

  @Column({ type: DataType.STRING(200), allowNull: false })
  declare title: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare description: string;

  @Default(DesignPrincipleStatus.Active)
  @Column({ type: DataType.STRING(10), allowNull: false })
  declare status: CreationOptional<DesignPrincipleStatus>;

  @Default(0)
  @Column({ type: DataType.INTEGER, allowNull: false })
  declare displayOrder: CreationOptional<number>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @UpdatedAt
  declare updatedAt: CreationOptional<Date>;
}
