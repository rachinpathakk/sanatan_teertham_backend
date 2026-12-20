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
} from 'sequelize-typescript';

import { Media } from '../../media/models/media.model';
import { TempleUpdate } from './temple-update.model';

/** An image, video or public document attached to a progress update. */
@Table({
  tableName: 'temple_update_media',
  underscored: true,
  timestamps: true,
  updatedAt: false,
})
export class TempleUpdateMedia extends Model<
  InferAttributes<TempleUpdateMedia>,
  InferCreationAttributes<TempleUpdateMedia>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  @ForeignKey(() => TempleUpdate)
  @Column({ type: DataType.UUID, allowNull: false })
  declare templeUpdateId: string;

  @ForeignKey(() => Media)
  @Column({ type: DataType.UUID, allowNull: false })
  declare mediaId: string;

  @Column({ type: DataType.STRING(300), allowNull: true })
  declare caption: CreationOptional<string | null>;

  @Default(0)
  @Column({ type: DataType.INTEGER, allowNull: false })
  declare displayOrder: CreationOptional<number>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @BelongsTo(() => TempleUpdate)
  declare templeUpdate?: NonAttribute<TempleUpdate>;

  @BelongsTo(() => Media)
  declare media?: NonAttribute<Media>;
}
