import type {
  CreationOptional,
  InferAttributes,
  InferCreationAttributes,
  NonAttribute,
} from 'sequelize';
import {
  BelongsToMany,
  Column,
  CreatedAt,
  DataType,
  Default,
  HasMany,
  Model,
  PrimaryKey,
  Table,
  UpdatedAt,
} from 'sequelize-typescript';

import { Permission } from './permission.model';
import { RolePermission } from './role-permission.model';
import { UserRole } from './user-role.model';

/**
 * A named set of permissions. The five system roles (is_system) are created by
 * the RBAC seeder; their codes cannot change and they cannot be deleted, but
 * their permissions can be adjusted by holders of `roles.manage`.
 */
@Table({ tableName: 'roles', underscored: true, timestamps: true })
export class Role extends Model<
  InferAttributes<Role>,
  InferCreationAttributes<Role>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  /** Upper-case identifier, e.g. ADMIN. Unique. */
  @Column({ type: DataType.STRING(50), allowNull: false })
  declare code: string;

  @Column({ type: DataType.STRING(100), allowNull: false })
  declare name: string;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare description: CreationOptional<string | null>;

  @Default(false)
  @Column({ type: DataType.BOOLEAN, allowNull: false })
  declare isSystem: CreationOptional<boolean>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @UpdatedAt
  declare updatedAt: CreationOptional<Date>;

  @BelongsToMany(() => Permission, () => RolePermission)
  declare permissions?: NonAttribute<Permission[]>;

  @HasMany(() => UserRole)
  declare userRoles?: NonAttribute<UserRole[]>;
}
