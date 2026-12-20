'use strict';

const { addEnumCheck } = require('../utils/migration.helpers');

/*
 * SIMPLER DEVELOPMENT STATUSES
 *
 * The trust identifies, buys and legally verifies land outside this system,
 * and registers a temple only afterwards. The stages that tracked that work
 * are replaced by five plain statuses:
 *
 *   PLANNED, LAND_IDENTIFICATION, LAND_ACQUISITION,
 *   DOCUMENTATION, DESIGN_AND_APPROVAL  -> LAND_PURCHASED (work not started)
 *   UNDER_CONSTRUCTION                  -> WORK_STARTED
 *   CANCELLED                           -> ON_HOLD (no cancelled status any more)
 *   UNDER_RENOVATION, COMPLETED, ON_HOLD   unchanged
 *
 * Nothing is lost: the stage each changed temple had is kept in
 * temples.legacy_development_status (not exposed by any API) and written to
 * the audit log. Visitor statuses are not touched.
 *
 * land_parcels, and the temple_media rows about a parcel, are kept exactly as
 * they are: temple_media and the former projects refer to the table. The
 * application no longer reads or shows them.
 *
 * Down: a temple whose status has not changed since gets its exact old stage
 * back; LAND_PURCHASED and WORK_STARTED set later become PLANNED and
 * UNDER_CONSTRUCTION. Audit entries are permanent and stay.
 */

const OLD_STATUSES = [
  'PLANNED',
  'LAND_IDENTIFICATION',
  'LAND_ACQUISITION',
  'DOCUMENTATION',
  'DESIGN_AND_APPROVAL',
  'UNDER_CONSTRUCTION',
  'UNDER_RENOVATION',
  'COMPLETED',
  'ON_HOLD',
  'CANCELLED',
];
const NEW_STATUSES = [
  'LAND_PURCHASED',
  'WORK_STARTED',
  'ON_HOLD',
  'UNDER_RENOVATION',
  'COMPLETED',
];

/** The new status of an old stage, as SQL over `column`. */
const toNew = (column) => `CASE ${column}
  WHEN 'UNDER_CONSTRUCTION' THEN 'WORK_STARTED'
  WHEN 'CANCELLED' THEN 'ON_HOLD'
  ELSE 'LAND_PURCHASED' END`;

const PERMISSIONS = [
  {
    code: 'temple_development.read',
    from: "View every temple's development records: land, plan, milestones, updates, scope and budget",
    to: "View every temple's development records: plan, milestones, updates, scope and budget",
  },
  {
    code: 'temple_development.manage',
    from: "Edit a temple's land parcels, development plan, scope and design principles",
    to: "Edit a temple's development plan, scope and design principles",
  },
];

const dropStatusCheck = (queryInterface, transaction) =>
  queryInterface.removeConstraint(
    'temples',
    'temples_development_status_check',
    { transaction },
  );

const setDefault = (queryInterface, value, transaction) =>
  queryInterface.sequelize.query(
    `ALTER TABLE temples ALTER COLUMN development_status SET DEFAULT '${value}'`,
    { transaction },
  );

async function describePermissions(queryInterface, key, transaction) {
  for (const permission of PERMISSIONS) {
    await queryInterface.sequelize.query(
      `UPDATE permissions SET description = :description, updated_at = now() WHERE code = :code`,
      {
        replacements: { code: permission.code, description: permission[key] },
        transaction,
      },
    );
  }
}

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const run = (sql) => queryInterface.sequelize.query(sql, { transaction });

      await queryInterface.addColumn(
        'temples',
        'legacy_development_status',
        { type: Sequelize.STRING(30), allowNull: true },
        { transaction },
      );
      await dropStatusCheck(queryInterface, transaction);
      await run(
        `UPDATE temples
            SET legacy_development_status = development_status,
                development_status = ${toNew('development_status')}
          WHERE development_status NOT IN ('UNDER_RENOVATION', 'COMPLETED', 'ON_HOLD')`,
      );
      await run(
        `INSERT INTO audit_logs (action, entity_type, entity_id, changes, metadata)
         SELECT 'temple.development_status_simplified', 'Temple', id,
                jsonb_build_object('developmentStatus', jsonb_build_object(
                  'from', legacy_development_status, 'to', development_status)),
                jsonb_build_object('migration', '20261215000019')
           FROM temples WHERE legacy_development_status IS NOT NULL`,
      );
      await addEnumCheck(
        queryInterface,
        'temples',
        'development_status',
        NEW_STATUSES,
        transaction,
      );
      await setDefault(queryInterface, 'LAND_PURCHASED', transaction);
      await describePermissions(queryInterface, 'to', transaction);
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const run = (sql) => queryInterface.sequelize.query(sql, { transaction });

      await dropStatusCheck(queryInterface, transaction);
      await run(
        `UPDATE temples
            SET development_status = CASE
              WHEN legacy_development_status IS NOT NULL
                   AND development_status = ${toNew('legacy_development_status')}
                THEN legacy_development_status
              WHEN development_status = 'LAND_PURCHASED' THEN 'PLANNED'
              WHEN development_status = 'WORK_STARTED' THEN 'UNDER_CONSTRUCTION'
              ELSE development_status END`,
      );
      await addEnumCheck(
        queryInterface,
        'temples',
        'development_status',
        OLD_STATUSES,
        transaction,
      );
      await setDefault(queryInterface, 'PLANNED', transaction);
      await queryInterface.removeColumn(
        'temples',
        'legacy_development_status',
        {
          transaction,
        },
      );
      await describePermissions(queryInterface, 'from', transaction);
    });
  },
};
