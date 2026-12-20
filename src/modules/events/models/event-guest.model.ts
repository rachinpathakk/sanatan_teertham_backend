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

import { Media } from '../../media/models/media.model';
import { GuestType } from '../events.enums';
import { Event } from './event.model';

/** A guest, speaker or spiritual leader shown on the event page. */
@Table({ tableName: 'event_guests', underscored: true, timestamps: true })
export class EventGuest extends Model<
  InferAttributes<EventGuest>,
  InferCreationAttributes<EventGuest>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  @ForeignKey(() => Event)
  @Column({ type: DataType.UUID, allowNull: false })
  declare eventId: string;

  @Column({ type: DataType.STRING(200), allowNull: false })
  declare name: string;

  @Column({ type: DataType.STRING(200), allowNull: false })
  declare designation: string;

  @Column({ type: DataType.STRING(200), allowNull: true })
  declare organisation: CreationOptional<string | null>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare shortBio: CreationOptional<string | null>;

  @ForeignKey(() => Media)
  @Column({ type: DataType.UUID, allowNull: true })
  declare photoMediaId: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(20), allowNull: false })
  declare guestType: GuestType;

  @Default(0)
  @Column({ type: DataType.INTEGER, allowNull: false })
  declare displayOrder: CreationOptional<number>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @UpdatedAt
  declare updatedAt: CreationOptional<Date>;

  @BelongsTo(() => Event)
  declare event?: NonAttribute<Event>;

  @BelongsTo(() => Media)
  declare photo?: NonAttribute<Media | null>;
}
