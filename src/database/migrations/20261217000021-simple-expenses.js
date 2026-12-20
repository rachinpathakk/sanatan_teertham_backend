'use strict';

const { addCheck, addEnumCheck } = require('../utils/migration.helpers');

/*
 * EXPENSES WITHOUT AN APPROVAL WORKFLOW
 *
 * An administrator (a trustee) records an expense and it counts at once:
 *
 *   DRAFT, SUBMITTED, APPROVED -> RECORDED (counts)
 *   REJECTED                   -> VOIDED   (does not count; its reason is kept)
 *   VOIDED                        unchanged (shown as removed)
 *
 * The old status is kept in expenses.legacy_status and every changed expense
 * gets an audit entry. Vendor, invoice, payment, approval and document columns
 * and their values stay in the table; the application no longer reads or
 * writes them, so payment_method becomes optional.
 *
 * The permission expenses.approve is removed. A role that had it can now record
 * expenses (expenses.manage).
 *
 * Down: an expense whose status has not changed since gets its old one back; a
 * new expense becomes a DRAFT.
 */

const OLD_STATUSES = ['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'VOIDED'];
const NEW_STATUSES = ['RECORDED', 'VOIDED'];
const MIGRATED =
  "CASE legacy_status WHEN 'REJECTED' THEN 'VOIDED' ELSE 'RECORDED' END";

const DROPPED_CHECKS = [
  'expenses_status_check',
  'expenses_approval_check',
  'expenses_self_approval_check',
  'expenses_rejection_reason_check',
  'expenses_is_public_check',
];

const APPROVE =
  'Approve or reject expenses submitted by others (never your own)';
const DESCRIPTIONS = [
  [
    'expenses.manage',
    'Record, edit and remove expenses, and choose which are shown publicly',
  ],
  [
    'temple_budgets.manage',
    "Set a temple's assigned budget and what money information is shown publicly",
  ],
];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const run = (sql, replacements) =>
        queryInterface.sequelize.query(sql, { transaction, replacements });

      await queryInterface.addColumn(
        'expenses',
        'legacy_status',
        { type: Sequelize.STRING(10), allowNull: true },
        { transaction },
      );
      for (const name of DROPPED_CHECKS)
        await queryInterface.removeConstraint('expenses', name, {
          transaction,
        });
      await run(
        'ALTER TABLE expenses ALTER COLUMN payment_method DROP NOT NULL',
      );
      await run(
        `UPDATE expenses SET legacy_status = status WHERE status <> 'VOIDED'`,
      );
      await run(
        `UPDATE expenses
            SET status = ${MIGRATED},
                voided_by = CASE WHEN legacy_status = 'REJECTED' THEN COALESCE(updated_by, created_by) ELSE voided_by END,
                voided_at = CASE WHEN legacy_status = 'REJECTED' THEN updated_at ELSE voided_at END,
                void_reason = CASE WHEN legacy_status = 'REJECTED' THEN rejection_reason ELSE void_reason END
          WHERE legacy_status IS NOT NULL`,
      );
      await run(
        `INSERT INTO audit_logs (action, entity_type, entity_id, changes, metadata)
         SELECT 'expense.workflow_removed', 'Expense', id,
                jsonb_build_object('status', jsonb_build_object('from', legacy_status, 'to', status)),
                jsonb_build_object('migration', '20261217000021')
           FROM expenses WHERE legacy_status IS NOT NULL`,
      );
      await addEnumCheck(
        queryInterface,
        'expenses',
        'status',
        NEW_STATUSES,
        transaction,
      );
      await addCheck(
        queryInterface,
        'expenses',
        'expenses_is_public_check',
        "NOT is_public OR status = 'RECORDED'",
        transaction,
      );
      await run(
        `ALTER TABLE expenses ALTER COLUMN status SET DEFAULT 'RECORDED'`,
      );

      await run(
        `INSERT INTO role_permissions (role_id, permission_id)
         SELECT rp.role_id, manage.id
           FROM role_permissions rp
           JOIN permissions approve ON approve.id = rp.permission_id AND approve.code = 'expenses.approve'
           JOIN permissions manage ON manage.code = 'expenses.manage'
         ON CONFLICT (role_id, permission_id) DO NOTHING`,
      );
      await run(`DELETE FROM permissions WHERE code = 'expenses.approve'`);
      for (const [code, description] of DESCRIPTIONS)
        await run(
          'UPDATE permissions SET description = :description, updated_at = now() WHERE code = :code',
          { code, description },
        );
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const run = (sql, replacements) =>
        queryInterface.sequelize.query(sql, { transaction, replacements });

      await queryInterface.removeConstraint(
        'expenses',
        'expenses_is_public_check',
        { transaction },
      );

      await queryInterface.removeConstraint(
        'expenses',
        'expenses_status_check',
        { transaction },
      );
      await run(
        `UPDATE expenses
            SET status = CASE
                  WHEN legacy_status IS NOT NULL AND status = ${MIGRATED} THEN legacy_status
                  WHEN status = 'RECORDED' THEN 'DRAFT'
                  ELSE status END,
                payment_method = COALESCE(payment_method, 'OTHER')`,
      );
      await run(
        `UPDATE expenses SET voided_by = NULL, voided_at = NULL, void_reason = NULL WHERE status = 'REJECTED'`,
      );
      await run(
        `UPDATE expenses SET is_public = false WHERE status <> 'APPROVED'`,
      );
      await addCheck(
        queryInterface,
        'expenses',
        'expenses_is_public_check',
        "NOT is_public OR status = 'APPROVED'",
        transaction,
      );
      await run(
        'ALTER TABLE expenses ALTER COLUMN payment_method SET NOT NULL',
      );
      await run(`ALTER TABLE expenses ALTER COLUMN status SET DEFAULT 'DRAFT'`);
      await addEnumCheck(
        queryInterface,
        'expenses',
        'status',
        OLD_STATUSES,
        transaction,
      );
      await addCheck(
        queryInterface,
        'expenses',
        'expenses_approval_check',
        "status <> 'APPROVED' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL)",
        transaction,
      );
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
      await queryInterface.removeColumn('expenses', 'legacy_status', {
        transaction,
      });
      await run(
        `INSERT INTO permissions (code, description) VALUES ('expenses.approve', :description)
         ON CONFLICT (code) DO NOTHING`,
        { description: APPROVE },
      );
      await run(
        `INSERT INTO role_permissions (role_id, permission_id)
         SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
          WHERE r.code IN ('SUPER_ADMIN', 'ADMIN') AND p.code = 'expenses.approve'
         ON CONFLICT (role_id, permission_id) DO NOTHING`,
      );
    });
  },
};
