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
import { User } from '../../users/models/user.model';
import {
  TestimonialContext,
  TestimonialModerationStatus,
} from '../content.enums';

/**
 * A person's experience of the trust, in their own words. Public only when
 * moderationStatus is APPROVED, consentToPublish is true and publishedAt is
 * set (also enforced by CHECK constraints). submitterEmail is staff-only.
 */
@Table({ tableName: 'testimonials', underscored: true, timestamps: true })
export class Testimonial extends Model<
  InferAttributes<Testimonial>,
  InferCreationAttributes<Testimonial>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  @Column({ type: DataType.STRING(100), allowNull: false })
  declare displayName: string;

  @Column({ type: DataType.STRING(150), allowNull: true })
  declare title: CreationOptional<string | null>;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare content: string;

  @Column({ type: DataType.STRING(100), allowNull: true })
  declare location: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(25), allowNull: true })
  declare context: CreationOptional<TestimonialContext | null>;

  @Column({ type: DataType.STRING(150), allowNull: true })
  declare relationship: CreationOptional<string | null>;

  /** Optional 1-5 rating chosen by the person; NULL when not rated. */
  @Column({ type: DataType.SMALLINT, allowNull: true })
  declare rating: CreationOptional<number | null>;

  @ForeignKey(() => Media)
  @Column({ type: DataType.UUID, allowNull: true })
  declare profileMediaId: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(254), allowNull: true })
  declare submitterEmail: CreationOptional<string | null>;

  @Default(false)
  @Column({ type: DataType.BOOLEAN, allowNull: false })
  declare consentToPublish: CreationOptional<boolean>;

  @Default(TestimonialModerationStatus.Pending)
  @Column({ type: DataType.STRING(10), allowNull: false })
  declare moderationStatus: CreationOptional<TestimonialModerationStatus>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare moderationNote: CreationOptional<string | null>;

  @ForeignKey(() => User)
  @Column({ type: DataType.UUID, allowNull: true })
  declare moderatedBy: CreationOptional<string | null>;

  @Column({ type: DataType.DATE, allowNull: true })
  declare moderatedAt: CreationOptional<Date | null>;

  @Default(false)
  @Column({ type: DataType.BOOLEAN, allowNull: false })
  declare isFeatured: CreationOptional<boolean>;

  @Default(0)
  @Column({ type: DataType.INTEGER, allowNull: false })
  declare displayOrder: CreationOptional<number>;

  @Default(DataType.NOW)
  @Column({ type: DataType.DATE, allowNull: false })
  declare submittedAt: CreationOptional<Date>;

  @Column({ type: DataType.DATE, allowNull: true })
  declare publishedAt: CreationOptional<Date | null>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @UpdatedAt
  declare updatedAt: CreationOptional<Date>;

  @BelongsTo(() => Media)
  declare profileImage?: NonAttribute<Media | null>;
}
