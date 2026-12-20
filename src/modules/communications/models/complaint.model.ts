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
import { User } from '../../users/models/user.model';
import { ComplaintCategory, ComplaintStatus } from '../communications.enums';

/**
 * A complaint or grievance. Personal data and private: staff with
 * complaints.read only. The public can file one and look up its status
 * (number + the email or phone given), nothing more.
 */
@Table({ tableName: 'complaints', underscored: true, timestamps: true })
export class Complaint extends Model<
  InferAttributes<Complaint>,
  InferCreationAttributes<Complaint>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  /** CMP-YYYY-NNNNNN. */
  @Column({ type: DataType.STRING(32), allowNull: false })
  declare complaintNumber: string;

  @Column({ type: DataType.STRING(200), allowNull: false })
  declare complainantName: string;

  @Column({ type: DataType.STRING(254), allowNull: true })
  declare email: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(32), allowNull: true })
  declare phone: CreationOptional<string | null>;

  @ForeignKey(() => Temple)
  @Column({ type: DataType.UUID, allowNull: true })
  declare templeId: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(20), allowNull: false })
  declare category: ComplaintCategory;

  @Column({ type: DataType.STRING(200), allowNull: false })
  declare subject: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare description: string;

  @Default(ComplaintStatus.Submitted)
  @Column({ type: DataType.STRING(15), allowNull: false })
  declare status: CreationOptional<ComplaintStatus>;

  @Column({ type: DataType.UUID, allowNull: true })
  declare assignedTo: CreationOptional<string | null>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare resolutionNotes: CreationOptional<string | null>;

  @Column({ type: DataType.DATE, allowNull: true })
  declare resolvedAt: CreationOptional<Date | null>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @UpdatedAt
  declare updatedAt: CreationOptional<Date>;

  @BelongsTo(() => Temple)
  declare temple?: NonAttribute<Temple | null>;

  @BelongsTo(() => User, { foreignKey: 'assignedTo', constraints: false })
  declare assignee?: NonAttribute<User | null>;
}
