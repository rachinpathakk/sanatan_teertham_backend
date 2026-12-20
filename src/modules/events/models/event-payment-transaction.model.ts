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

import {
  PaymentGatewayName,
  PaymentTransactionStatus,
} from '../../payments/payments.constants';
import { EventRegistration } from './event-registration.model';

/**
 * One gateway payment attempt for a paid registration. Kept apart from
 * donations; never deleted; at most one SUCCESS per registration.
 */
@Table({
  tableName: 'event_payment_transactions',
  underscored: true,
  timestamps: true,
})
export class EventPaymentTransaction extends Model<
  InferAttributes<EventPaymentTransaction>,
  InferCreationAttributes<EventPaymentTransaction>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  @ForeignKey(() => EventRegistration)
  @Column({ type: DataType.UUID, allowNull: false })
  declare eventRegistrationId: string;

  @Column({ type: DataType.STRING(20), allowNull: false })
  declare gateway: PaymentGatewayName;

  @Column({ type: DataType.STRING(100), allowNull: false })
  declare gatewayOrderId: string;

  @Column({ type: DataType.STRING(100), allowNull: true })
  declare gatewayPaymentId: CreationOptional<string | null>;

  @Column({ type: DataType.DECIMAL(14, 2), allowNull: false })
  declare amount: string;

  @Column({ type: DataType.STRING(3), allowNull: false })
  declare currency: string;

  @Default(PaymentTransactionStatus.Created)
  @Column({ type: DataType.STRING(20), allowNull: false })
  declare status: CreationOptional<PaymentTransactionStatus>;

  @Column({ type: DataType.STRING(500), allowNull: true })
  declare failureReason: CreationOptional<string | null>;

  @Column({ type: DataType.DATE, allowNull: true })
  declare verifiedAt: CreationOptional<Date | null>;

  @Column({ type: DataType.JSONB, allowNull: true })
  declare gatewayMetadata: CreationOptional<Record<string, unknown> | null>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @UpdatedAt
  declare updatedAt: CreationOptional<Date>;

  @BelongsTo(() => EventRegistration)
  declare registration?: NonAttribute<EventRegistration>;
}
