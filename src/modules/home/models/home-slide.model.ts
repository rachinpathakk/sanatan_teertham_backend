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
import { HomeSlidePlacement } from '../home.enums';

/**
 * Staff-managed homepage content: a hero slide (heading, text, background
 * image and an optional button) or an "About" photograph of the trust. Only
 * active rows are public. A button needs both ctaLabel and ctaLink (CHECK).
 */
@Table({ tableName: 'home_slides', underscored: true, timestamps: true })
export class HomeSlide extends Model<
  InferAttributes<HomeSlide>,
  InferCreationAttributes<HomeSlide>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  @Default(HomeSlidePlacement.Hero)
  @Column({ type: DataType.STRING(10), allowNull: false })
  declare placement: CreationOptional<HomeSlidePlacement>;

  @Column({ type: DataType.STRING(120), allowNull: true })
  declare eyebrow: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(150), allowNull: false })
  declare title: string;

  @Column({ type: DataType.STRING(600), allowNull: true })
  declare description: CreationOptional<string | null>;

  @ForeignKey(() => Media)
  @Column({ type: DataType.UUID, allowNull: true })
  declare imageMediaId: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(60), allowNull: true })
  declare ctaLabel: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(300), allowNull: true })
  declare ctaLink: CreationOptional<string | null>;

  @Default(0)
  @Column({ type: DataType.INTEGER, allowNull: false })
  declare displayOrder: CreationOptional<number>;

  @Default(true)
  @Column({ type: DataType.BOOLEAN, allowNull: false })
  declare isActive: CreationOptional<boolean>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @UpdatedAt
  declare updatedAt: CreationOptional<Date>;

  @BelongsTo(() => Media)
  declare image?: NonAttribute<Media | null>;
}
