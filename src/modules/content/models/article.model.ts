import type {
  CreationOptional,
  InferAttributes,
  InferCreationAttributes,
  NonAttribute,
} from 'sequelize';
import {
  BelongsTo,
  BelongsToMany,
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
import { ArticleCategory } from './article-category.model';
import { Category } from './category.model';

/**
 * An article of Insights & Stories: people's thoughts, knowledge and stories
 * about Sanatan Dharma. Public once created. (News and announcements are events.)
 */
@Table({ tableName: 'articles', underscored: true, timestamps: true })
export class Article extends Model<
  InferAttributes<Article>,
  InferCreationAttributes<Article>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  @Column({ type: DataType.STRING(200), allowNull: false })
  declare title: string;

  @Column({ type: DataType.STRING(200), allowNull: false })
  declare slug: string;

  // ARTICLE / ANNOUNCEMENT / EDUCATIONAL, NEWS / INSIGHT and the homepage flag of
  // earlier versions. Kept; only `section` is read, to leave the former news
  // articles (now announcements) out.
  @Default('ARTICLE')
  @Column({ type: DataType.STRING(15), allowNull: false })
  declare articleType: CreationOptional<string>;

  @Default('INSIGHT')
  @Column({ type: DataType.STRING(10), allowNull: false })
  declare section: CreationOptional<string>;

  @Default(false)
  @Column({ type: DataType.BOOLEAN, allowNull: false })
  declare isFeatured: CreationOptional<boolean>;

  /** Optional public byline. */
  @Column({ type: DataType.STRING(120), allowNull: true })
  declare authorName: CreationOptional<string | null>;

  /** Optional public picture of the author, shown beside the byline. */
  @ForeignKey(() => Media)
  @Column({ type: DataType.UUID, allowNull: true })
  declare authorMediaId: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(500), allowNull: true })
  declare excerpt: CreationOptional<string | null>;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare content: string;

  /** Written by earlier versions; the website now builds these from the article. */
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

  /** The status before drafts and news articles were removed; never written. */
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

  @BelongsTo(() => Media, 'featuredImageMediaId')
  declare featuredImage?: NonAttribute<Media | null>;

  @BelongsTo(() => Media, 'authorMediaId')
  declare authorImage?: NonAttribute<Media | null>;

  @BelongsToMany(() => Category, () => ArticleCategory)
  declare categories?: NonAttribute<Category[]>;
}
