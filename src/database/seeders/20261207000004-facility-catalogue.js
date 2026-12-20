'use strict';

const { facilities, seedFacilities } = require('../utils/reference-data');

/**
 * The facility catalogue (src/database/seed-data/facilities.json). Seeding the
 * catalogue does not attach any facility to any temple.
 */
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction((transaction) =>
      seedFacilities(queryInterface.sequelize, transaction),
    );
  },

  // Fails, on purpose, while a temple still lists a catalogue facility.
  async down(queryInterface) {
    await queryInterface.sequelize.query(
      'DELETE FROM facilities WHERE code IN (:codes)',
      {
        replacements: { codes: facilities.map((facility) => facility.code) },
      },
    );
  },
};
