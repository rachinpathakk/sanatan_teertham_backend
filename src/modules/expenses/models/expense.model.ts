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

import { LegacyProject } from '../../temple-development/models/legacy-project.model';
import { Temple } from '../../temples/models/temple.model';
import { ExpenseStatus } from '../expenses.enums';
import { ExpenseCategory } from './expense-category.model';

/**
 * An organisational expense, paid from the common pool. Optionally tagged
 * with the temple it was spent on; never linked to donations. Rows can never be
 * deleted (database trigger): removing one marks it VOIDED.
 *
 * The vendor, invoice, payment, document and approval columns hold what earlier
 * versions recorded. They are kept, and no longer read, written or returned.
 */
@Table({ tableName: 'expenses', underscored: true, timestamps: true })
export class Expense extends Model<
  InferAttributes<Expense>,
  InferCreationAttributes<Expense>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  /** EXP-YYYY-NNNNNN. */
  @Column({ type: DataType.STRING(32), allowNull: false })
  declare expenseNumber: string;

  @ForeignKey(() => ExpenseCategory)
  @Column({ type: DataType.UUID, allowNull: false })
  declare expenseCategoryId: string;

  @ForeignKey(() => Temple)
  @Column({ type: DataType.UUID, allowNull: true })
  declare templeId: CreationOptional<string | null>;

  /**
   * The project the expense was tagged with before projects became part of
   * temples. History only: new expenses are tagged with a temple.
   */
  @ForeignKey(() => LegacyProject)
  @Column({ type: DataType.UUID, allowNull: true })
  declare legacyProjectId: CreationOptional<string | null>;

  /** What the money was spent on, in a few words. */
  @Column({ type: DataType.STRING(200), allowNull: false })
  declare title: string;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare description: CreationOptional<string | null>;

  @Column({ type: DataType.DECIMAL(14, 2), allowNull: false })
  declare amount: string;

  @Column({ type: DataType.STRING(3), allowNull: false })
  declare currency: string;

  @Column({ type: DataType.DATEONLY, allowNull: false })
  declare expenseDate: string;

  @Column({ type: DataType.STRING(200), allowNull: true })
  declare vendorName: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(100), allowNull: true })
  declare invoiceNumber: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(20), allowNull: true })
  declare paymentMethod: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(100), allowNull: true })
  declare paymentReference: CreationOptional<string | null>;

  @Column({ type: DataType.UUID, allowNull: true })
  declare supportingDocumentMediaId: CreationOptional<string | null>;

  @Default(ExpenseStatus.Recorded)
  @Column({ type: DataType.STRING(10), allowNull: false })
  declare status: CreationOptional<ExpenseStatus>;

  /** The status under the former approval workflow; never written. */
  @Column({ type: DataType.STRING(10), allowNull: true })
  declare legacyStatus: CreationOptional<string | null>;

  @Column({ type: DataType.UUID, allowNull: false })
  declare createdBy: string;

  @Column({ type: DataType.UUID, allowNull: true })
  declare updatedBy: CreationOptional<string | null>;

  @Column({ type: DataType.DATE, allowNull: true })
  declare submittedAt: CreationOptional<Date | null>;

  @Column({ type: DataType.UUID, allowNull: true })
  declare approvedBy: CreationOptional<string | null>;

  @Column({ type: DataType.DATE, allowNull: true })
  declare approvedAt: CreationOptional<Date | null>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare rejectionReason: CreationOptional<string | null>;

  @Column({ type: DataType.UUID, allowNull: true })
  declare voidedBy: CreationOptional<string | null>;

  @Column({ type: DataType.DATE, allowNull: true })
  declare voidedAt: CreationOptional<Date | null>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare voidReason: CreationOptional<string | null>;

  /**
   * Show this expense (date, category, title, amount) on its temple's public
   * page, while the temple's expensesPublic is on.
   */
  @Default(false)
  @Column({ type: DataType.BOOLEAN, allowNull: false })
  declare isPublic: CreationOptional<boolean>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @UpdatedAt
  declare updatedAt: CreationOptional<Date>;

  @BelongsTo(() => ExpenseCategory)
  declare category?: NonAttribute<ExpenseCategory>;

  @BelongsTo(() => Temple)
  declare temple?: NonAttribute<Temple | null>;

  @BelongsTo(() => LegacyProject)
  declare legacyProject?: NonAttribute<LegacyProject | null>;
}
