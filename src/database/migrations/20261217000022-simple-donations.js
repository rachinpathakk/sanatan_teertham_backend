'use strict';

const { addCheck } = require('../utils/migration.helpers');

/*
 * DONATIONS WITHOUT DONOR RECORDS OR RECEIPTS
 *
 * The optional name and email of a donor are stored on the donation itself.
 * Those of existing donations are copied from donors.
 *
 * Nothing is deleted. donors (with phone numbers and addresses given earlier),
 * receipts and donations.donor_id stay as historical records: financial rows
 * must not disappear, and donations refer to them. The application no longer
 * reads, writes or shows them, and issues no new receipts.
 *
 * Down: the name and email of donations made since are moved into donors again.
 */

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.addColumn(
        'donations',
        'donor_name',
        { type: Sequelize.STRING(200), allowNull: true },
        { transaction },
      );
      await queryInterface.addColumn(
        'donations',
        'donor_email',
        { type: Sequelize.STRING(254), allowNull: true },
        { transaction },
      );
      await queryInterface.sequelize.query(
        `UPDATE donations d SET donor_name = o.full_name, donor_email = o.email
           FROM donors o WHERE o.id = d.donor_id`,
        { transaction },
      );
      await addCheck(
        queryInterface,
        'donations',
        'donations_donor_email_lowercase_check',
        'donor_email = lower(donor_email)',
        transaction,
      );
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(
        `DO $$
         DECLARE d record; new_id uuid;
         BEGIN
           FOR d IN SELECT id, donor_name, donor_email FROM donations
                     WHERE donor_id IS NULL AND (donor_name IS NOT NULL OR donor_email IS NOT NULL)
           LOOP
             INSERT INTO donors (full_name, email)
               VALUES (COALESCE(d.donor_name, 'Name not given'), d.donor_email) RETURNING id INTO new_id;
             UPDATE donations SET donor_id = new_id WHERE id = d.id;
           END LOOP;
         END $$`,
        { transaction },
      );
      await queryInterface.removeConstraint(
        'donations',
        'donations_donor_email_lowercase_check',
        { transaction },
      );
      await queryInterface.removeColumn('donations', 'donor_email', {
        transaction,
      });
      await queryInterface.removeColumn('donations', 'donor_name', {
        transaction,
      });
    });
  },
};
