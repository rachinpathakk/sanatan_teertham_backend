'use strict';

const {
  designPrinciples,
  seedDesignPrinciples,
} = require('../utils/reference-data');

/** The organisation's temple design principles (src/database/seed-data/temple-design-principles.json). */
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction((transaction) =>
      seedDesignPrinciples(queryInterface.sequelize, transaction),
    );
  },

  // Fails, on purpose, while a project still references a principle.
  async down(queryInterface) {
    await queryInterface.sequelize.query(
      'DELETE FROM temple_design_principles WHERE code IN (:codes)',
      {
        replacements: {
          codes: designPrinciples.map((principle) => principle.code),
        },
      },
    );
  },
};
