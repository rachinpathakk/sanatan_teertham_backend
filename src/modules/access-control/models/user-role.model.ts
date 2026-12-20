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
} from 'sequelize-typescript';

import { User } from '../../users/models/user.model';
import { Role } from './role.model';

/** Assignment of one role to one user. Unique (user_id, role_id). */
@Table({
  tableName: 'user_roles',
  underscored: true,
  timestamps: true,
  updatedAt: false,
})
export class UserRole extends Model<
  InferAttributes<UserRole>,
  InferCreationAttributes<UserRole>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  @ForeignKey(() => User)
  @Column({ type: DataType.UUID, allowNull: false })
  declare userId: string;

  @ForeignKey(() => Role)
  @Column({ type: DataType.UUID, allowNull: false })
  declare roleId: string;

  /** Who granted the role (NULL for seeded or migrated assignments). */
  @Column({ type: DataType.UUID, allowNull: true })
  declare assignedBy: CreationOptional<string | null>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @BelongsTo(() => User, { foreignKey: 'userId' })
  declare user?: NonAttribute<User>;

  @BelongsTo(() => Role)
  declare role?: NonAttribute<Role>;
}
