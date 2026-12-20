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
import { TrustDocumentStatus, TrustDocumentType } from '../governance.enums';
import { Trustee } from './trustee.model';

/**
 * An official trust document. The file lives on the PRIVATE storage disk and
 * is only downloadable through the permission-checked admin endpoint.
 * Documents are archived, never deleted.
 */
@Table({ tableName: 'trust_documents', underscored: true, timestamps: true })
export class TrustDocument extends Model<
  InferAttributes<TrustDocument>,
  InferCreationAttributes<TrustDocument>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  @ForeignKey(() => Trustee)
  @Column({ type: DataType.UUID, allowNull: true })
  declare trusteeId: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(200), allowNull: false })
  declare title: string;

  @Column({ type: DataType.STRING(40), allowNull: false })
  declare documentType: TrustDocumentType;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare description: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(100), allowNull: true })
  declare referenceNumber: CreationOptional<string | null>;

  @Column({ type: DataType.DATEONLY, allowNull: true })
  declare issuedOn: CreationOptional<string | null>;

  @Column({ type: DataType.DATEONLY, allowNull: true })
  declare validUntil: CreationOptional<string | null>;

  @ForeignKey(() => Media)
  @Column({ type: DataType.UUID, allowNull: false })
  declare mediaId: string;

  @Default(TrustDocumentStatus.Active)
  @Column({ type: DataType.STRING(10), allowNull: false })
  declare status: CreationOptional<TrustDocumentStatus>;

  @Column({ type: DataType.UUID, allowNull: true })
  declare uploadedBy: CreationOptional<string | null>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @UpdatedAt
  declare updatedAt: CreationOptional<Date>;

  @BelongsTo(() => Trustee)
  declare trustee?: NonAttribute<Trustee | null>;

  @BelongsTo(() => Media)
  declare file?: NonAttribute<Media>;
}
