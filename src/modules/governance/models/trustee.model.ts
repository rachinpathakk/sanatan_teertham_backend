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

import { Media } from '../../media/models/media.model';
import { TrusteeStatus } from '../governance.enums';
import { TrusteeTerm } from './trustee-term.model';

/**
 * A member of the trust's board. Trustees are NOT login users: a trustee who
 * also administers the website has a separate user account. Contact details
 * (email, phone, address) are private and never returned by public endpoints.
 */
@Table({ tableName: 'trustees', underscored: true, timestamps: true })
export class Trustee extends Model<
  InferAttributes<Trustee>,
  InferCreationAttributes<Trustee>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  @Column({ type: DataType.STRING(200), allowNull: false })
  declare fullName: string;

  @Column({ type: DataType.STRING(150), allowNull: false })
  declare designation: string;

  @Column({ type: DataType.STRING(254), allowNull: true })
  declare email: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(32), allowNull: true })
  declare phone: CreationOptional<string | null>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare address: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(150), allowNull: true })
  declare occupation: CreationOptional<string | null>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare professionalBackground: CreationOptional<string | null>;

  @ForeignKey(() => Media)
  @Column({ type: DataType.UUID, allowNull: true })
  declare photoMediaId: CreationOptional<string | null>;

  @Column({ type: DataType.DATEONLY, allowNull: false })
  declare appointmentDate: string;

  @Default(TrusteeStatus.Active)
  @Column({ type: DataType.STRING(10), allowNull: false })
  declare status: CreationOptional<TrusteeStatus>;

  @Default(0)
  @Column({ type: DataType.INTEGER, allowNull: false })
  declare displayOrder: CreationOptional<number>;

  @Column({ type: DataType.UUID, allowNull: true })
  declare createdBy: CreationOptional<string | null>;

  @Column({ type: DataType.UUID, allowNull: true })
  declare updatedBy: CreationOptional<string | null>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @UpdatedAt
  declare updatedAt: CreationOptional<Date>;

  @BelongsTo(() => Media, { foreignKey: 'photoMediaId', constraints: false })
  declare photo?: NonAttribute<Media | null>;

  @HasMany(() => TrusteeTerm)
  declare terms?: NonAttribute<TrusteeTerm[]>;
}
