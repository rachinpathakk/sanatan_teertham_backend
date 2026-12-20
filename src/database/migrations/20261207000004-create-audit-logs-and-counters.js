'use strict';

const {
  uuidPrimaryKey,
  createdAt,
  addIndex,
  forbidRowChanges,
} = require('../utils/migration.helpers');

/**
 * - forbid_row_change(): trigger function used to make history immutable
 *   (the audit log here; financial tables in later migrations).
 * - audit_logs: append-only record of administrative and financial actions.
 *   No foreign keys on purpose: the trail must outlive what it describes.
 * - document_counters: per-year sequences for document numbers
 *   (DON-2026-000001, RCT-…, EXP-…), incremented inside the caller's transaction.
 */
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(
        `CREATE OR REPLACE FUNCTION forbid_row_change() RETURNS trigger
         LANGUAGE plpgsql AS $$
         BEGIN
           RAISE EXCEPTION '% on table % is not allowed', TG_OP, TG_TABLE_NAME
             USING ERRCODE = 'restrict_violation';
         END;
         $$`,
        { transaction },
      );

      await queryInterface.createTable(
        'audit_logs',
        {
          id: uuidPrimaryKey(Sequelize),
          action: { type: Sequelize.STRING(100), allowNull: false },
          entity_type: { type: Sequelize.STRING(100), allowNull: false },
          entity_id: { type: Sequelize.UUID, allowNull: true },
          actor_user_id: { type: Sequelize.UUID, allowNull: true },
          actor_email: { type: Sequelize.STRING(255), allowNull: true },
          // Field-level before/after values: genuinely variable per entity.
          changes: { type: Sequelize.JSONB, allowNull: true },
          metadata: { type: Sequelize.JSONB, allowNull: true },
          request_id: { type: Sequelize.STRING(128), allowNull: true },
          ip_address: { type: Sequelize.STRING(64), allowNull: true },
          user_agent: { type: Sequelize.STRING(255), allowNull: true },
          ...createdAt(Sequelize),
        },
        { transaction },
      );
      await addIndex(
        queryInterface,
        'audit_logs',
        ['entity_type', 'entity_id', 'created_at'],
        transaction,
      );
      await addIndex(
        queryInterface,
        'audit_logs',
        ['actor_user_id', 'created_at'],
        transaction,
      );
      await addIndex(queryInterface, 'audit_logs', ['action'], transaction);
      await addIndex(queryInterface, 'audit_logs', ['created_at'], transaction);
      await forbidRowChanges(
        queryInterface,
        'audit_logs',
        ['UPDATE', 'DELETE'],
        transaction,
      );

      await queryInterface.createTable(
        'document_counters',
        {
          scope: {
            type: Sequelize.STRING(40),
            primaryKey: true,
            allowNull: false,
          },
          last_value: { type: Sequelize.BIGINT, allowNull: false },
          updated_at: {
            type: Sequelize.DATE,
            allowNull: false,
            defaultValue: Sequelize.fn('now'),
          },
        },
        { transaction },
      );
      await queryInterface.sequelize.query(
        'ALTER TABLE document_counters ADD CONSTRAINT document_counters_last_value_check CHECK (last_value > 0)',
        { transaction },
      );
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.dropTable('document_counters', { transaction });
      await queryInterface.dropTable('audit_logs', { transaction });
      await queryInterface.sequelize.query(
        'DROP FUNCTION IF EXISTS forbid_row_change()',
        { transaction },
      );
    });
  },
};
