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

export enum WebhookEventStatus {
  Processed = 'PROCESSED',
  Ignored = 'IGNORED',
}

/**
 * One received gateway webhook delivery, keyed by the gateway's event id. The
 * unique (gateway, event_id) index makes processing idempotent: a redelivered
 * event is recognised and skipped. The payload itself is not stored.
 */
@Table({
  tableName: 'payment_webhook_events',
  underscored: true,
  timestamps: true,
  updatedAt: false,
})
export class PaymentWebhookEvent extends Model<
  InferAttributes<PaymentWebhookEvent>,
  InferCreationAttributes<PaymentWebhookEvent>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  @Column({ type: DataType.STRING(20), allowNull: false })
  declare gateway: string;

  @Column({ type: DataType.STRING(200), allowNull: false })
  declare eventId: string;

  @Column({ type: DataType.STRING(100), allowNull: false })
  declare eventType: string;

  @Column({ type: DataType.STRING(10), allowNull: false })
  declare status: WebhookEventStatus;

  /** Short machine-readable result, e.g. "donation:confirmed". */
  @Column({ type: DataType.STRING(100), allowNull: true })
  declare outcome: CreationOptional<string | null>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;
}
