'use strict';

const { rbac, seedRbac } = require('../utils/reference-data');

/**
 * The permission catalogue, the five system roles and their default grants
 * (src/database/seed-data/rbac.json). SUPER_ADMIN gets every permission except
 * the event-operation ones: event management belongs to ADMIN by default.
 */
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction((transaction) =>
      seedRbac(queryInterface.sequelize, transaction),
    );
  },

  // Fails, on purpose, while a system role is still assigned to a user.
  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(
        'DELETE FROM roles WHERE code IN (:codes)',
        {
          replacements: { codes: rbac.roles.map((role) => role.code) },
          transaction,
        },
      );
      await queryInterface.sequelize.query(
        'DELETE FROM permissions WHERE code IN (:codes)',
        {
          replacements: {
            codes: rbac.permissions.map((permission) => permission.code),
          },
          transaction,
        },
      );
    });
  },
};
