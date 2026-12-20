import type {
  CreationOptional,
  InferAttributes,
  InferCreationAttributes,
} from 'sequelize';
import {
  BelongsTo,
  Column,
  CreatedAt,
  DataType,
  ForeignKey,
  Model,
  PrimaryKey,
  Table,
  UpdatedAt,
} from 'sequelize-typescript';

import { User } from '../../users/models/user.model';

/**
 * One issued refresh token. The token itself is never stored, only its
 * SHA-256 hash, so a database leak does not yield usable tokens.
 *
 * Tokens issued from the same login share a `familyId`. Each refresh revokes
 * the presented token and issues a successor in the same family; presenting a
 * revoked token again (reuse) revokes the whole family.
 */
@Table({ tableName: 'refresh_tokens', underscored: true, timestamps: true })
export class RefreshToken extends Model<
  InferAttributes<RefreshToken, { omit: 'user' }>,
  InferCreationAttributes<RefreshToken, { omit: 'user' }>
> {
  /** Equals the JWT `jti` claim of the token. */
  @PrimaryKey
  @Column(DataType.UUID)
  declare id: string;

  @ForeignKey(() => User)
  @Column({ type: DataType.UUID, allowNull: false })
  declare userId: string;

  @BelongsTo(() => User, { onDelete: 'CASCADE' })
  declare user?: User;

  @Column({ type: DataType.UUID, allowNull: false })
  declare familyId: string;

  /** Hex SHA-256 of the full token string. */
  @Column({ type: DataType.STRING(64), allowNull: false, unique: true })
  declare tokenHash: string;

  @Column({ type: DataType.DATE, allowNull: false })
  declare expiresAt: Date;

  @Column({ type: DataType.DATE, allowNull: true })
  declare revokedAt: CreationOptional<Date | null>;

  /** The successor issued when this token was rotated. */
  @Column({ type: DataType.UUID, allowNull: true })
  declare replacedByTokenId: CreationOptional<string | null>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @UpdatedAt
  declare updatedAt: CreationOptional<Date>;
}
