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
  HasMany,
  Model,
  PrimaryKey,
  Table,
  UpdatedAt,
} from 'sequelize-typescript';

import { RegistrationPaymentStatus, RegistrationStatus } from '../events.enums';
import { EventPaymentTransaction } from './event-payment-transaction.model';
import { Event } from './event.model';
import { EventTicketType } from './event-ticket-type.model';

/**
 * A registration for an event. Personal data (name, email, phone) is visible
 * only to staff with event_registrations.read. One active registration per
 * email per event (partial unique index).
 */
@Table({
  tableName: 'event_registrations',
  underscored: true,
  timestamps: true,
})
export class EventRegistration extends Model<
  InferAttributes<EventRegistration>,
  InferCreationAttributes<EventRegistration>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  /** REG-YYYY-NNNNNN. */
  @Column({ type: DataType.STRING(32), allowNull: false })
  declare registrationNumber: string;

  @ForeignKey(() => Event)
  @Column({ type: DataType.UUID, allowNull: false })
  declare eventId: string;

  @ForeignKey(() => EventTicketType)
  @Column({ type: DataType.UUID, allowNull: true })
  declare ticketTypeId: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(200), allowNull: false })
  declare participantName: string;

  @Column({ type: DataType.STRING(254), allowNull: false })
  declare email: string;

  @Column({ type: DataType.STRING(32), allowNull: true })
  declare phone: CreationOptional<string | null>;

  @Default(1)
  @Column({ type: DataType.INTEGER, allowNull: false })
  declare numberOfParticipants: CreationOptional<number>;

  @Column({ type: DataType.STRING(12), allowNull: false })
  declare registrationStatus: RegistrationStatus;

  @Column({ type: DataType.STRING(12), allowNull: false })
  declare paymentStatus: RegistrationPaymentStatus;

  /** Ticket price × participants, captured at registration (paid registrations only). */
  @Column({ type: DataType.DECIMAL(14, 2), allowNull: true })
  declare amountDue: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(3), allowNull: true })
  declare currency: CreationOptional<string | null>;

  @Column({ type: DataType.DATE, allowNull: true })
  declare holdExpiresAt: CreationOptional<Date | null>;

  @Column({ type: DataType.DATE, allowNull: true })
  declare confirmedAt: CreationOptional<Date | null>;

  @Column({ type: DataType.DATE, allowNull: true })
  declare cancelledAt: CreationOptional<Date | null>;

  @Column({ type: DataType.STRING(500), allowNull: true })
  declare cancellationReason: CreationOptional<string | null>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @UpdatedAt
  declare updatedAt: CreationOptional<Date>;

  @BelongsTo(() => Event)
  declare event?: NonAttribute<Event>;

  @BelongsTo(() => EventTicketType)
  declare ticketType?: NonAttribute<EventTicketType | null>;

  @HasMany(() => EventPaymentTransaction)
  declare transactions?: NonAttribute<EventPaymentTransaction[]>;
}
