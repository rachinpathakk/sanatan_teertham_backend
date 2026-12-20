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
  Model,
  PrimaryKey,
  Table,
  UpdatedAt,
} from 'sequelize-typescript';

export enum MediaVisibility {
  /** Website assets, served to anyone. */
  Public = 'PUBLIC',
  /** Documents, served only through permission-checked endpoints. */
  Private = 'PRIVATE',
}

export enum MediaKind {
  Image = 'IMAGE',
  Document = 'DOCUMENT',
  /** A website video (MP4, WebM, QuickTime). */
  Video = 'VIDEO',
}

/**
 * Metadata of one stored file. The bytes live on a storage disk (`public` or
 * `private`, matching `visibility`), never in PostgreSQL. Every table that
 * uses a file references `media.id` with ON DELETE RESTRICT, so a file in use
 * cannot be deleted.
 */
@Table({ tableName: 'media', underscored: true, timestamps: true })
export class Media extends Model<
  InferAttributes<Media>,
  InferCreationAttributes<Media>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  @Column({ type: DataType.STRING(10), allowNull: false })
  declare visibility: MediaVisibility;

  @Column({ type: DataType.STRING(10), allowNull: false })
  declare kind: MediaKind;

  @Column({ type: DataType.STRING(1024), allowNull: false })
  declare storageKey: string;

  @Column({ type: DataType.STRING(255), allowNull: false })
  declare originalFilename: string;

  /** Detected from the file's bytes, never taken from the client. */
  @Column({ type: DataType.STRING(100), allowNull: false })
  declare contentType: string;

  @Column({ type: DataType.INTEGER, allowNull: false })
  declare sizeBytes: number;

  @Column({ type: DataType.STRING(200), allowNull: true })
  declare title: CreationOptional<string | null>;

  /** Alternative text for images (accessibility). */
  @Column({ type: DataType.STRING(300), allowNull: true })
  declare altText: CreationOptional<string | null>;

  @Column({ type: DataType.UUID, allowNull: true })
  declare uploadedBy: CreationOptional<string | null>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @UpdatedAt
  declare updatedAt: CreationOptional<Date>;
}
