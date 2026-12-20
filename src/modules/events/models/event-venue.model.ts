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

import { Temple } from '../../temples/models/temple.model';
import { VenueType } from '../events.enums';
import { Event } from './event.model';

/** Where an event takes place: one of the trust's temples, or a custom address. An event may have several. */
@Table({ tableName: 'event_venues', underscored: true, timestamps: true })
export class EventVenue extends Model<
  InferAttributes<EventVenue>,
  InferCreationAttributes<EventVenue>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  @ForeignKey(() => Event)
  @Column({ type: DataType.UUID, allowNull: false })
  declare eventId: string;

  @Column({ type: DataType.STRING(10), allowNull: false })
  declare venueType: VenueType;

  @ForeignKey(() => Temple)
  @Column({ type: DataType.UUID, allowNull: true })
  declare templeId: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(200), allowNull: true })
  declare venueName: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(500), allowNull: true })
  declare address: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(100), allowNull: true })
  declare city: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(100), allowNull: true })
  declare district: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(100), allowNull: true })
  declare state: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(100), allowNull: true })
  declare country: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(20), allowNull: true })
  declare postalCode: CreationOptional<string | null>;

  @Column({ type: DataType.DECIMAL(9, 6), allowNull: true })
  declare latitude: CreationOptional<string | null>;

  @Column({ type: DataType.DECIMAL(9, 6), allowNull: true })
  declare longitude: CreationOptional<string | null>;

  /** Optional per-venue timings when they differ from the event's. */
  @Column({ type: DataType.DATE, allowNull: true })
  declare startDateTime: CreationOptional<Date | null>;

  @Column({ type: DataType.DATE, allowNull: true })
  declare endDateTime: CreationOptional<Date | null>;

  @Default(0)
  @Column({ type: DataType.INTEGER, allowNull: false })
  declare displayOrder: CreationOptional<number>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @UpdatedAt
  declare updatedAt: CreationOptional<Date>;

  @BelongsTo(() => Event)
  declare event?: NonAttribute<Event>;

  @BelongsTo(() => Temple)
  declare temple?: NonAttribute<Temple | null>;
}
