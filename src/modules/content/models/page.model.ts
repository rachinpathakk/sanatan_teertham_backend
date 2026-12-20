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

import { PublicationStatus } from '../../../common/enums/publication-status.enum';
import { Media } from '../../media/models/media.model';
import { PageType } from '../content.enums';

/**
 * The heading, summary, image and search texts laid over a built-in page of the
 * website (home, about, mission, donate, donations). Read-only: the content of
 * the website is managed in its own modules. At most one page is the HOME page (partial unique index).
 */
@Table({ tableName: 'pages', underscored: true, timestamps: true })
export class Page extends Model<
  InferAttributes<Page>,
  InferCreationAttributes<Page>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  @Column({ type: DataType.STRING(200), allowNull: false })
  declare title: string;

  @Column({ type: DataType.STRING(200), allowNull: false })
  declare slug: string;

  @Default(PageType.Standard)
  @Column({ type: DataType.STRING(10), allowNull: false })
  declare pageType: CreationOptional<PageType>;

  @Column({ type: DataType.STRING(500), allowNull: true })
  declare summary: CreationOptional<string | null>;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare content: string;

  @Column({ type: DataType.STRING(150), allowNull: true })
  declare seoTitle: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(320), allowNull: true })
  declare seoDescription: CreationOptional<string | null>;

  @ForeignKey(() => Media)
  @Column({ type: DataType.UUID, allowNull: true })
  declare featuredImageMediaId: CreationOptional<string | null>;

  @Default(PublicationStatus.Published)
  @Column({ type: DataType.STRING(10), allowNull: false })
  declare status: CreationOptional<PublicationStatus>;

  /** The status before drafts were removed; never written. */
  @Column({ type: DataType.STRING(10), allowNull: true })
  declare legacyStatus: CreationOptional<string | null>;

  @Column({ type: DataType.DATE, allowNull: true })
  declare publishedAt: CreationOptional<Date | null>;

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
}
