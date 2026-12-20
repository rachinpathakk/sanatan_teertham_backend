'use strict';

const {
  uuidPrimaryKey,
  timestamps,
  foreignKey,
  addCheck,
  addEnumCheck,
  addIndex,
  forbidRowChanges,
  CURRENCY_CHECK,
} = require('../utils/migration.helpers');

const EXPENSE_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'APPROVED',
  'REJECTED',
  'VOIDED',
];
const PAYMENT_METHODS = [
  'CASH',
  'CHEQUE',
  'BANK_TRANSFER',
  'UPI',
  'CARD',
  'OTHER',
];

/**
 * Organisational expenses, paid from the common collection pool. An expense
 * MAY be tagged with a temple and/or a project for reporting; organisation-wide
 * expenses have neither. There is no link to donors or donations.
 *
 * Only APPROVED expenses count as recorded expenditure. Approval is enforced
 * as a separate step by a different person (approved_by <> created_by), and
 * expenses are never deleted: mistakes are VOIDED with a reason.
 */
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable(
        'expense_categories',
        {
          id: uuidPrimaryKey(Sequelize),
          code: { type: Sequelize.STRING(50), allowNull: false },
          name: { type: Sequelize.STRING(100), allowNull: false },
          description: { type: Sequelize.TEXT, allowNull: true },
          is_active: {
            type: Sequelize.BOOLEAN,
            allowNull: false,
            defaultValue: true,
          },
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addIndex(
        queryInterface,
        'expense_categories',
        ['code'],
        transaction,
        { unique: true },
      );
      await addIndex(
        queryInterface,
        'expense_categories',
        ['name'],
        transaction,
        { unique: true },
      );
      await addCheck(
        queryInterface,
        'expense_categories',
        'expense_categories_code_format_check',
        "code ~ '^[A-Z][A-Z0-9_]*$'",
        transaction,
      );

      await queryInterface.createTable(
        'expenses',
        {
          id: uuidPrimaryKey(Sequelize),
          expense_number: { type: Sequelize.STRING(32), allowNull: false },
          expense_category_id: foreignKey(Sequelize, 'expense_categories'),
          temple_id: foreignKey(Sequelize, 'temples', { allowNull: true }),
          project_id: foreignKey(Sequelize, 'projects', { allowNull: true }),
          title: { type: Sequelize.STRING(200), allowNull: false },
          description: { type: Sequelize.TEXT, allowNull: true },
          amount: { type: Sequelize.DECIMAL(14, 2), allowNull: false },
          currency: { type: Sequelize.STRING(3), allowNull: false },
          expense_date: { type: Sequelize.DATEONLY, allowNull: false },
          vendor_name: { type: Sequelize.STRING(200), allowNull: true },
          invoice_number: { type: Sequelize.STRING(100), allowNull: true },
          payment_method: { type: Sequelize.STRING(20), allowNull: false },
          payment_reference: { type: Sequelize.STRING(100), allowNull: true },
          supporting_document_media_id: foreignKey(Sequelize, 'media', {
            allowNull: true,
          }),
          status: {
            type: Sequelize.STRING(10),
            allowNull: false,
            defaultValue: 'DRAFT',
          },
          created_by: foreignKey(Sequelize, 'users'),
          updated_by: foreignKey(Sequelize, 'users', {
            allowNull: true,
            onDelete: 'SET NULL',
          }),
          submitted_at: { type: Sequelize.DATE, allowNull: true },
          approved_by: foreignKey(Sequelize, 'users', { allowNull: true }),
          approved_at: { type: Sequelize.DATE, allowNull: true },
          rejection_reason: { type: Sequelize.TEXT, allowNull: true },
          voided_by: foreignKey(Sequelize, 'users', { allowNull: true }),
          voided_at: { type: Sequelize.DATE, allowNull: true },
          void_reason: { type: Sequelize.TEXT, allowNull: true },
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addIndex(
        queryInterface,
        'expenses',
        ['expense_number'],
        transaction,
        { unique: true },
      );
      await addEnumCheck(
        queryInterface,
        'expenses',
        'status',
        EXPENSE_STATUSES,
        transaction,
      );
      await addEnumCheck(
        queryInterface,
        'expenses',
        'payment_method',
        PAYMENT_METHODS,
        transaction,
      );
      await addCheck(
        queryInterface,
        'expenses',
        'expenses_amount_check',
        'amount > 0',
        transaction,
      );
      await addCheck(
        queryInterface,
        'expenses',
        'expenses_currency_check',
        CURRENCY_CHECK(),
        transaction,
      );
      await addCheck(
        queryInterface,
        'expenses',
        'expenses_approval_check',
        "status <> 'APPROVED' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL)",
        transaction,
      );
      // Segregation of duties: nobody approves their own expense.
      await addCheck(
        queryInterface,
        'expenses',
        'expenses_self_approval_check',
        'approved_by IS NULL OR approved_by <> created_by',
        transaction,
      );
      await addCheck(
        queryInterface,
        'expenses',
        'expenses_rejection_reason_check',
        "status <> 'REJECTED' OR rejection_reason IS NOT NULL",
        transaction,
      );
      await addCheck(
        queryInterface,
        'expenses',
        'expenses_void_check',
        "status <> 'VOIDED' OR (void_reason IS NOT NULL AND voided_by IS NOT NULL AND voided_at IS NOT NULL)",
        transaction,
      );
      await addIndex(
        queryInterface,
        'expenses',
        ['status', 'expense_date'],
        transaction,
      );
      await addIndex(
        queryInterface,
        'expenses',
        ['expense_category_id'],
        transaction,
      );
      await addIndex(queryInterface, 'expenses', ['temple_id'], transaction);
      await addIndex(queryInterface, 'expenses', ['project_id'], transaction);
      await addIndex(queryInterface, 'expenses', ['created_by'], transaction);
      await forbidRowChanges(
        queryInterface,
        'expenses',
        ['DELETE'],
        transaction,
      );
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.dropTable('expenses', { transaction });
      await queryInterface.dropTable('expense_categories', { transaction });
    });
  },
};
