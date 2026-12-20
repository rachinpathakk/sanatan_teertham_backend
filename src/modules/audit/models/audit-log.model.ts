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
} from 'sequelize-typescript';

/**
 * Append-only audit trail (UPDATE and DELETE are rejected by a trigger).
 * No foreign keys: an entry must outlive the user or record it describes.
 */
@Table({
  tableName: 'audit_logs',
  underscored: true,
  timestamps: true,
  updatedAt: false,
})
export class AuditLog extends Model<
  InferAttributes<AuditLog>,
  InferCreationAttributes<AuditLog>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  /** `<entity>.<verb>`, e.g. `expense.approved`. */
  @Column({ type: DataType.STRING(100), allowNull: false })
  declare action: string;

  @Column({ type: DataType.STRING(100), allowNull: false })
  declare entityType: string;

  @Column({ type: DataType.UUID, allowNull: true })
  declare entityId: CreationOptional<string | null>;

  @Column({ type: DataType.UUID, allowNull: true })
  declare actorUserId: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(255), allowNull: true })
  declare actorEmail: CreationOptional<string | null>;

  @Column({ type: DataType.JSONB, allowNull: true })
  declare changes: CreationOptional<Record<string, unknown> | null>;

  @Column({ type: DataType.JSONB, allowNull: true })
  declare metadata: CreationOptional<Record<string, unknown> | null>;

  @Column({ type: DataType.STRING(128), allowNull: true })
  declare requestId: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(64), allowNull: true })
  declare ipAddress: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(255), allowNull: true })
  declare userAgent: CreationOptional<string | null>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;
}
