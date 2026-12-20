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

import { Trustee } from './trustee.model';

/** A term of office. Governance history: terms are corrected or closed, never deleted. */
@Table({ tableName: 'trustee_terms', underscored: true, timestamps: true })
export class TrusteeTerm extends Model<
  InferAttributes<TrusteeTerm>,
  InferCreationAttributes<TrusteeTerm>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  @ForeignKey(() => Trustee)
  @Column({ type: DataType.UUID, allowNull: false })
  declare trusteeId: string;

  @Column({ type: DataType.STRING(150), allowNull: false })
  declare designation: string;

  @Column({ type: DataType.DATEONLY, allowNull: false })
  declare startDate: string;

  /** Null while the term is ongoing. */
  @Column({ type: DataType.DATEONLY, allowNull: true })
  declare endDate: CreationOptional<string | null>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare notes: CreationOptional<string | null>;

  @Column({ type: DataType.UUID, allowNull: true })
  declare createdBy: CreationOptional<string | null>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @UpdatedAt
  declare updatedAt: CreationOptional<Date>;

  @BelongsTo(() => Trustee)
  declare trustee?: NonAttribute<Trustee>;
}
