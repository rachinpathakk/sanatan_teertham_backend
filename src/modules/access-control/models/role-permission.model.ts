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

import { Permission } from './permission.model';
import { Role } from './role.model';

/** Grant of one permission to one role. Unique (role_id, permission_id). */
@Table({
  tableName: 'role_permissions',
  underscored: true,
  timestamps: true,
  updatedAt: false,
})
export class RolePermission extends Model<
  InferAttributes<RolePermission>,
  InferCreationAttributes<RolePermission>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  @ForeignKey(() => Role)
  @Column({ type: DataType.UUID, allowNull: false })
  declare roleId: string;

  @ForeignKey(() => Permission)
  @Column({ type: DataType.UUID, allowNull: false })
  declare permissionId: string;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @BelongsTo(() => Role)
  declare role?: NonAttribute<Role>;

  @BelongsTo(() => Permission)
  declare permission?: NonAttribute<Permission>;
}
