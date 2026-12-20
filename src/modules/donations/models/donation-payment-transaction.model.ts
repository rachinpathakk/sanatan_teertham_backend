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
import { Donation } from './donation.model';

/**
 * One payment attempt for a donation (gateway order/payment, or an offline
 * receipt of money). At most one SUCCESS per donation and each gateway payment
 * id at most once (partial unique indexes); rows can never be deleted.
 */
@Table({
  tableName: 'donation_payment_transactions',
  underscored: true,
  timestamps: true,
})
export class DonationPaymentTransaction extends Model<
  InferAttributes<DonationPaymentTransaction>,
  InferCreationAttributes<DonationPaymentTransaction>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  @ForeignKey(() => Donation)
  @Column({ type: DataType.UUID, allowNull: false })
  declare donationId: string;

  @Column({ type: DataType.STRING(20), allowNull: false })
  declare gateway: PaymentGatewayName;

  @Column({ type: DataType.STRING(100), allowNull: true })
  declare gatewayOrderId: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(100), allowNull: true })
  declare gatewayPaymentId: CreationOptional<string | null>;

  /** Bank, UPI or cheque reference of an offline payment. */
  @Column({ type: DataType.STRING(100), allowNull: true })
  declare gatewayReference: CreationOptional<string | null>;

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

  /** Non-sensitive gateway details (method, error code). Never card data or full payloads. */
  @Column({ type: DataType.JSONB, allowNull: true })
  declare gatewayMetadata: CreationOptional<Record<string, unknown> | null>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @UpdatedAt
  declare updatedAt: CreationOptional<Date>;

  @BelongsTo(() => Donation)
  declare donation?: NonAttribute<Donation>;
}
