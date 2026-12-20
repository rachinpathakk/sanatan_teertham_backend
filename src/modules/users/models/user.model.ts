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

import { Role } from '../../access-control/models/role.model';
import { UserRole } from '../../access-control/models/user-role.model';

/**
 * `users` table. Schema is owned by migrations (src/database/migrations);
 * keep this model in sync with them.
 *
 * Fields use `declare` so TypeScript class fields never shadow Sequelize's
 * attribute getters/setters.
 *
 * `passwordHash` is excluded by the default scope; only authentication code
 * reads it, through `User.scope(UserScope.WithPassword)`.
 *
 * Authorization comes from roles (user_roles -> roles -> role_permissions).
 * A user without roles can sign in but holds no administrative permission.
 */
export enum UserScope {
  WithPassword = 'withPassword',
}

@Table({
  tableName: 'users',
  underscored: true,
  timestamps: true,
  defaultScope: { attributes: { exclude: ['passwordHash'] } },
  scopes: {
    [UserScope.WithPassword]: { attributes: { include: ['passwordHash'] } },
  },
})
export class User extends Model<
  InferAttributes<User>,
  InferCreationAttributes<User>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  /** Always stored lower-cased (see normalizeEmail). Unique index in DB. */
  @Column({ type: DataType.STRING(255), allowNull: false, unique: true })
  declare email: string;

  @Column({ type: DataType.STRING(255), allowNull: false })
  declare passwordHash: string;

  @Column({ type: DataType.STRING(100), allowNull: false })
  declare firstName: string;

  @Column({ type: DataType.STRING(100), allowNull: true })
  declare lastName: CreationOptional<string | null>;

  @Default(true)
  @Column({ type: DataType.BOOLEAN, allowNull: false })
  declare isActive: CreationOptional<boolean>;

  @Column({ type: DataType.DATE, allowNull: true })
  declare lastLoginAt: CreationOptional<Date | null>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @UpdatedAt
  declare updatedAt: CreationOptional<Date>;

  @HasMany(() => UserRole, { foreignKey: 'userId' })
  declare userRoles?: NonAttribute<UserRole[]>;

  @BelongsToMany(() => Role, {
    through: () => UserRole,
    foreignKey: 'userId',
    otherKey: 'roleId',
  })
  declare roles?: NonAttribute<Role[]>;
}
