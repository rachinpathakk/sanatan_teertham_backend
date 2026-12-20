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

import { Media } from '../../media/models/media.model';
import { EntryType, EventKind, EventStatus, EventType } from '../events.enums';
import { EventGuest } from './event-guest.model';
import { EventMedia } from './event-media.model';
import { EventRegistration } from './event-registration.model';
import { EventTicketType } from './event-ticket-type.model';
import { EventVenue } from './event-venue.model';

/**
 * An event (recurring temple activities are temple schedules, not events) or an
 * announcement (kind). reservedParticipants counts seats held by PENDING
 * and CONFIRMED registrations; a CHECK keeps it within maxParticipants.
 */
@Table({ tableName: 'events', underscored: true, timestamps: true })
export class Event extends Model<
  InferAttributes<Event>,
  InferCreationAttributes<Event>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  @Default(EventKind.Event)
  @Column({ type: DataType.STRING(15), allowNull: false })
  declare kind: CreationOptional<EventKind>;

  @Column({ type: DataType.STRING(200), allowNull: false })
  declare title: string;

  @Column({ type: DataType.STRING(200), allowNull: false })
  declare slug: string;

  @Column({ type: DataType.STRING(500), allowNull: true })
  declare shortDescription: CreationOptional<string | null>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare description: CreationOptional<string | null>;

  @Default(EventType.Other)
  @Column({ type: DataType.STRING(30), allowNull: false })
  declare eventType: CreationOptional<EventType>;

  @Default(EntryType.Free)
  @Column({ type: DataType.STRING(30), allowNull: false })
  declare entryType: CreationOptional<EntryType>;

  /** Null only for an announcement (CHECK constraint). */
  @Column({ type: DataType.DATE, allowNull: true })
  declare startDateTime: CreationOptional<Date | null>;

  /** Null: no end was given. */
  @Column({ type: DataType.DATE, allowNull: true })
  declare endDateTime: CreationOptional<Date | null>;

  @Column({ type: DataType.DATE, allowNull: true })
  declare registrationStartDate: CreationOptional<Date | null>;

  @Column({ type: DataType.DATE, allowNull: true })
  declare registrationEndDate: CreationOptional<Date | null>;

  /** NULL: no overall limit. */
  @Column({ type: DataType.INTEGER, allowNull: true })
  declare maxParticipants: CreationOptional<number | null>;

  @Default(0)
  @Column({ type: DataType.INTEGER, allowNull: false })
  declare reservedParticipants: CreationOptional<number>;

  /** True unless the entry is FREE (CHECK constraint). */
  @Default(false)
  @Column({ type: DataType.BOOLEAN, allowNull: false })
  declare registrationRequired: CreationOptional<boolean>;

  @Default(EventStatus.Published)
  @Column({ type: DataType.STRING(30), allowNull: false })
  declare status: CreationOptional<EventStatus>;

  /** DRAFT for an event that was unfinished when drafts were removed; never written. */
  @Column({ type: DataType.STRING(30), allowNull: true })
  declare legacyStatus: CreationOptional<string | null>;

  /** The news article an announcement was copied from; never written. */
  @Column({ type: DataType.UUID, allowNull: true })
  declare legacyArticleId: CreationOptional<string | null>;

  @ForeignKey(() => Media)
  @Column({ type: DataType.UUID, allowNull: true })
  declare featuredImageMediaId: CreationOptional<string | null>;

  @Column({ type: DataType.DATE, allowNull: true })
  declare publishedAt: CreationOptional<Date | null>;

  @Column({ type: DataType.DATE, allowNull: true })
  declare cancelledAt: CreationOptional<Date | null>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare cancellationReason: CreationOptional<string | null>;

  @Column({ type: DataType.UUID, allowNull: true })
  declare createdBy: CreationOptional<string | null>;

  @Column({ type: DataType.UUID, allowNull: true })
  declare updatedBy: CreationOptional<string | null>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @UpdatedAt
  declare updatedAt: CreationOptional<Date>;

  @BelongsTo(() => Media)
  declare featuredImage?: NonAttribute<Media | null>;

  @HasMany(() => EventVenue)
  declare venues?: NonAttribute<EventVenue[]>;

  @HasMany(() => EventTicketType)
  declare ticketTypes?: NonAttribute<EventTicketType[]>;

  @HasMany(() => EventGuest)
  declare guests?: NonAttribute<EventGuest[]>;

  @HasMany(() => EventMedia)
  declare mediaItems?: NonAttribute<EventMedia[]>;

  @HasMany(() => EventRegistration)
  declare registrations?: NonAttribute<EventRegistration[]>;
}
