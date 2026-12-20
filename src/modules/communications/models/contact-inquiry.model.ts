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

import { InquiryStatus } from '../communications.enums';

/** A contact-form message. Personal data: staff with contact_inquiries.read only. */
@Table({ tableName: 'contact_inquiries', underscored: true, timestamps: true })
export class ContactInquiry extends Model<
  InferAttributes<ContactInquiry>,
  InferCreationAttributes<ContactInquiry>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  @Column({ type: DataType.STRING(200), allowNull: false })
  declare name: string;

  @Column({ type: DataType.STRING(254), allowNull: false })
  declare email: string;

  @Column({ type: DataType.STRING(32), allowNull: true })
  declare phone: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(200), allowNull: false })
  declare subject: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare message: string;

  @Default(InquiryStatus.New)
  @Column({ type: DataType.STRING(15), allowNull: false })
  declare status: CreationOptional<InquiryStatus>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare internalNotes: CreationOptional<string | null>;

  @Column({ type: DataType.UUID, allowNull: true })
  declare handledBy: CreationOptional<string | null>;

  @Column({ type: DataType.DATE, allowNull: true })
  declare respondedAt: CreationOptional<Date | null>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @UpdatedAt
  declare updatedAt: CreationOptional<Date>;
}
