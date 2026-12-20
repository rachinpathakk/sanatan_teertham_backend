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
import { EventMediaType } from '../events.enums';
import { Event } from './event.model';

/** A public media item (banner, photo, gallery image, promotional material or document) of an event. */
@Table({ tableName: 'event_media', underscored: true, timestamps: true })
export class EventMedia extends Model<
  InferAttributes<EventMedia>,
  InferCreationAttributes<EventMedia>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  @ForeignKey(() => Event)
  @Column({ type: DataType.UUID, allowNull: false })
  declare eventId: string;

  @ForeignKey(() => Media)
  @Column({ type: DataType.UUID, allowNull: false })
  declare mediaId: string;

  @Column({ type: DataType.STRING(15), allowNull: false })
  declare mediaType: EventMediaType;

  @Column({ type: DataType.STRING(300), allowNull: true })
  declare caption: CreationOptional<string | null>;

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
  declare media?: NonAttribute<Media>;
}
