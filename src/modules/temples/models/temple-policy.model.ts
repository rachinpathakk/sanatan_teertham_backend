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

import { PolicyCategory, PolicyStatus } from '../temples.enums';
import { Temple } from './temple.model';

/** A visitor rule of a temple (dress code, mobile phones…). Only ACTIVE ones are public. */
@Table({ tableName: 'temple_policies', underscored: true, timestamps: true })
export class TemplePolicy extends Model<
  InferAttributes<TemplePolicy>,
  InferCreationAttributes<TemplePolicy>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  @ForeignKey(() => Temple)
  @Column({ type: DataType.UUID, allowNull: false })
  declare templeId: string;

  @Column({ type: DataType.STRING(200), allowNull: false })
  declare title: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare description: string;

  @Column({ type: DataType.STRING(30), allowNull: false })
  declare policyCategory: PolicyCategory;

  @Default(PolicyStatus.Active)
  @Column({ type: DataType.STRING(10), allowNull: false })
  declare status: CreationOptional<PolicyStatus>;

  @Column({ type: DataType.DATEONLY, allowNull: true })
  declare effectiveFrom: CreationOptional<string | null>;

  @Default(0)
  @Column({ type: DataType.INTEGER, allowNull: false })
  declare displayOrder: CreationOptional<number>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @UpdatedAt
  declare updatedAt: CreationOptional<Date>;

  @BelongsTo(() => Temple)
  declare temple?: NonAttribute<Temple>;
}
