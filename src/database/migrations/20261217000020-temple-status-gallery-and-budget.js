'use strict';

const { addCheck, addEnumCheck } = require('../utils/migration.helpers');

/*
 * TEMPLES: PUBLIC STATUS EXPLANATION, ONE GALLERY, SIMPLE BUDGET
 *
 * 1. temples.status_description / status_effective_date / status_expected_date:
 *    the public explanation of the current development status. Required by the
 *    API for ON_HOLD and UNDER_RENOVATION; existing temples start without one.
 *    Earlier statuses stay in audit_logs (temple.development_status_changed).
 * 2. temples.expenses_public and temples.remaining_budget_public: money is
 *    internal unless an administrator shows it. A temple with an expense that
 *    was already chosen to be public keeps showing it.
 * 3. One gallery. BEFORE, AFTER, PROGRESS and LAND photos become GALLERY items
 *    at the end of the gallery; the old type is kept in legacy_media_type.
 *      - LAND photos, and photos of a milestone that is not public, become
 *        hidden: an administrator can show them.
 *      - a photo used several times becomes one gallery item; the other rows
 *        keep their old type and are no longer shown anywhere.
 *      - DOCUMENT rows and items about a land parcel are kept untouched and are
 *        no longer returned by the application.
 * 4. No drafts. A temple left DRAFT by the publish workflow removed earlier is
 *    already hidden and becomes ARCHIVED; a DRAFT visitor rule becomes INACTIVE.
 *    Neither was public, and neither becomes public.
 *
 * Down restores the old media types, the allowed values and defaults, and drops
 * the new columns. What `up` hid or archived stays as it is.
 */

const NO_DRAFTS = [
  {
    table: 'temples',
    column: 'publication_status',
    from: ['DRAFT', 'PUBLISHED', 'ARCHIVED'],
    draft: 'ARCHIVED',
    initial: 'PUBLISHED',
  },
  {
    table: 'temple_policies',
    column: 'status',
    from: ['DRAFT', 'ACTIVE', 'INACTIVE'],
    draft: 'INACTIVE',
    initial: 'ACTIVE',
  },
];

const OLD_TYPES = "('BEFORE', 'AFTER', 'PROGRESS', 'LAND')";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const run = (sql) => queryInterface.sequelize.query(sql, { transaction });
      const add = (table, column, definition) =>
        queryInterface.addColumn(table, column, definition, { transaction });

      await add('temples', 'status_description', {
        type: Sequelize.TEXT,
        allowNull: true,
      });
      await add('temples', 'status_effective_date', {
        type: Sequelize.DATEONLY,
        allowNull: true,
      });
      await add('temples', 'status_expected_date', {
        type: Sequelize.DATEONLY,
        allowNull: true,
      });
      await addCheck(
        queryInterface,
        'temples',
        'temples_status_dates_check',
        'status_expected_date IS NULL OR status_effective_date IS NULL OR status_expected_date >= status_effective_date',
        transaction,
      );
      for (const column of ['expenses_public', 'remaining_budget_public']) {
        await add('temples', column, {
          type: Sequelize.BOOLEAN,
          allowNull: false,
          defaultValue: false,
        });
      }
      await run(
        `UPDATE temples SET expenses_public = true
          WHERE id IN (SELECT temple_id FROM expenses WHERE is_public AND temple_id IS NOT NULL)`,
      );

      await add('temple_media', 'legacy_media_type', {
        type: Sequelize.STRING(15),
        allowNull: true,
      });
      await run(
        `WITH items AS (
           SELECT m.id, m.temple_id, m.media_type, m.display_order, m.created_at,
                  ROW_NUMBER() OVER (
                    PARTITION BY m.temple_id, m.media_id
                    ORDER BY (m.media_type = 'GALLERY') DESC, (m.media_type <> 'LAND') DESC,
                             m.is_public DESC, m.created_at, m.id) AS copy
             FROM temple_media m
            WHERE m.land_parcel_id IS NULL AND m.temple_facility_id IS NULL
              AND m.temple_policy_id IS NULL AND m.media_type <> 'DOCUMENT'
         ), moved AS (
           SELECT i.id,
                  COALESCE((SELECT MAX(g.display_order) FROM temple_media g
                             WHERE g.temple_id = i.temple_id AND g.media_type = 'GALLERY'), 0)
                    + ROW_NUMBER() OVER (
                        PARTITION BY i.temple_id ORDER BY i.display_order, i.created_at, i.id) AS position
             FROM items i WHERE i.copy = 1 AND i.media_type IN ${OLD_TYPES}
         )
         UPDATE temple_media m
            SET legacy_media_type = m.media_type,
                media_type = 'GALLERY',
                display_order = moved.position,
                is_public = m.is_public AND m.media_type <> 'LAND'
                  AND NOT EXISTS (SELECT 1 FROM temple_milestones s
                                   WHERE s.id = m.milestone_id AND NOT s.is_public)
           FROM moved WHERE moved.id = m.id`,
      );

      for (const { table, column, from, draft, initial } of NO_DRAFTS) {
        await run(
          `UPDATE ${table} SET ${column} = '${draft}' WHERE ${column} = 'DRAFT'`,
        );
        await queryInterface.removeConstraint(
          table,
          `${table}_${column}_check`,
          { transaction },
        );
        await addEnumCheck(
          queryInterface,
          table,
          column,
          from.filter((value) => value !== 'DRAFT'),
          transaction,
        );
        await run(
          `ALTER TABLE ${table} ALTER COLUMN ${column} SET DEFAULT '${initial}'`,
        );
      }
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      for (const { table, column, from } of NO_DRAFTS) {
        await queryInterface.removeConstraint(
          table,
          `${table}_${column}_check`,
          { transaction },
        );
        await addEnumCheck(queryInterface, table, column, from, transaction);
        await queryInterface.sequelize.query(
          `ALTER TABLE ${table} ALTER COLUMN ${column} SET DEFAULT 'DRAFT'`,
          { transaction },
        );
      }
      await queryInterface.sequelize.query(
        `UPDATE temple_media SET media_type = legacy_media_type WHERE legacy_media_type IS NOT NULL`,
        { transaction },
      );
      await queryInterface.removeColumn('temple_media', 'legacy_media_type', {
        transaction,
      });
      await queryInterface.removeConstraint(
        'temples',
        'temples_status_dates_check',
        { transaction },
      );
      for (const column of [
        'remaining_budget_public',
        'expenses_public',
        'status_expected_date',
        'status_effective_date',
        'status_description',
      ]) {
        await queryInterface.removeColumn('temples', column, { transaction });
      }
    });
  },
};
