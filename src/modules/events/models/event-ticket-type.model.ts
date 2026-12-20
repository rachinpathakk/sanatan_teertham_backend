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

import { TicketTypeStatus } from '../events.enums';
import { Event } from './event.model';

/**
 * The price of a PAID event (one ticket type per event; events of earlier
 * versions may have several). reservedCount is kept within capacity by a CHECK.
 */
@Table({ tableName: 'event_ticket_types', underscored: true, timestamps: true })
export class EventTicketType extends Model<
  InferAttributes<EventTicketType>,
  InferCreationAttributes<EventTicketType>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  @ForeignKey(() => Event)
  @Column({ type: DataType.UUID, allowNull: false })
  declare eventId: string;

  @Column({ type: DataType.STRING(100), allowNull: false })
  declare name: string;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare description: CreationOptional<string | null>;

  /** Per participant. */
  @Column({ type: DataType.DECIMAL(12, 2), allowNull: false })
  declare price: string;

  @Column({ type: DataType.STRING(3), allowNull: false })
  declare currency: string;

  /** NULL: limited only by the event's capacity. */
  @Column({ type: DataType.INTEGER, allowNull: true })
  declare capacity: CreationOptional<number | null>;

  @Default(0)
  @Column({ type: DataType.INTEGER, allowNull: false })
  declare reservedCount: CreationOptional<number>;

  @Column({ type: DataType.DATE, allowNull: true })
  declare saleStartDate: CreationOptional<Date | null>;

  @Column({ type: DataType.DATE, allowNull: true })
  declare saleEndDate: CreationOptional<Date | null>;

  @Default(TicketTypeStatus.Active)
  @Column({ type: DataType.STRING(10), allowNull: false })
  declare status: CreationOptional<TicketTypeStatus>;

  @Default(0)
  @Column({ type: DataType.INTEGER, allowNull: false })
  declare displayOrder: CreationOptional<number>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @UpdatedAt
  declare updatedAt: CreationOptional<Date>;

  @BelongsTo(() => Event)
  declare event?: NonAttribute<Event>;
}
