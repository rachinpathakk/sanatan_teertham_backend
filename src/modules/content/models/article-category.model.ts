import type {
  CreationOptional,
  InferAttributes,
  InferCreationAttributes,
} from 'sequelize';
import {
  Column,
  CreatedAt,
  DataType,
  Default,
  ForeignKey,
  Model,
  PrimaryKey,
  Table,
} from 'sequelize-typescript';

import { Article } from './article.model';
import { Category } from './category.model';

/** Article ↔ category link (M:N). */
@Table({
  tableName: 'article_categories',
  underscored: true,
  timestamps: true,
  updatedAt: false,
})
export class ArticleCategory extends Model<
  InferAttributes<ArticleCategory>,
  InferCreationAttributes<ArticleCategory>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  @ForeignKey(() => Article)
  @Column({ type: DataType.UUID, allowNull: false })
  declare articleId: string;

  @ForeignKey(() => Category)
  @Column({ type: DataType.UUID, allowNull: false })
  declare categoryId: string;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;
}
