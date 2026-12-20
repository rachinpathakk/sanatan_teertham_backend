import type {
  CreationOptional,
  InferAttributes,
  InferCreationAttributes,
  NonAttribute,
} from 'sequelize';
import {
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

import { DonationPaymentMethod, DonationStatus } from '../donations.enums';
import { DonationPaymentTransaction } from './donation-payment-transaction.model';

/**
 * A donation to the common pool. Never linked to temples or
 * expenses. Financial history: rows can never be deleted (database trigger),
 * and SUCCESS always has a received_at time (CHECK constraint).
 * Anyone can give without an account and without saying who they are; a name or
 * email given is personal data: staff only, never public.
 */
@Table({ tableName: 'donations', underscored: true, timestamps: true })
export class Donation extends Model<
  InferAttributes<Donation>,
  InferCreationAttributes<Donation>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  /** DON-YYYY-NNNNNN. */
  @Column({ type: DataType.STRING(32), allowNull: false })
  declare donationNumber: string;

  @Column({ type: DataType.STRING(200), allowNull: true })
  declare donorName: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(254), allowNull: true })
  declare donorEmail: CreationOptional<string | null>;

  /**
   * The row of the former donors table, for donations made before the details
   * moved here. Never written or returned.
   */
  @Column({ type: DataType.UUID, allowNull: true })
  declare donorId: CreationOptional<string | null>;

  /** NUMERIC(14,2) as a string, e.g. "1500.00". */
  @Column({ type: DataType.DECIMAL(14, 2), allowNull: false })
  declare amount: string;

  @Column({ type: DataType.STRING(3), allowNull: false })
  declare currency: string;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare donationDate: CreationOptional<Date>;

  /** When the money was verified as received; reporting periods use this. */
  @Column({ type: DataType.DATE, allowNull: true })
  declare receivedAt: CreationOptional<Date | null>;

  @Default(DonationStatus.Pending)
  @Column({ type: DataType.STRING(10), allowNull: false })
  declare status: CreationOptional<DonationStatus>;

  @Column({ type: DataType.STRING(20), allowNull: false })
  declare paymentMethod: DonationPaymentMethod;

  /** Stated on donations of earlier versions; no longer asked, used or returned. */
  @Default('GENERAL')
  @Column({ type: DataType.STRING(30), allowNull: false })
  declare purpose: CreationOptional<string>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare notes: CreationOptional<string | null>;

  /** Staff member who recorded an offline donation. */
  @Column({ type: DataType.UUID, allowNull: true })
  declare recordedBy: CreationOptional<string | null>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @UpdatedAt
  declare updatedAt: CreationOptional<Date>;

  @HasMany(() => DonationPaymentTransaction)
  declare transactions?: NonAttribute<DonationPaymentTransaction[]>;
}
