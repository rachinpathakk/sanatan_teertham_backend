'use strict';

const {
  expenseCategories,
  seedExpenseCategories,
} = require('../utils/reference-data');

/** Default expense categories (src/database/seed-data/expense-categories.json). */
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction((transaction) =>
      seedExpenseCategories(queryInterface.sequelize, transaction),
    );
  },

  // Fails, on purpose, while expenses still reference a category.
  async down(queryInterface) {
    await queryInterface.sequelize.query(
      'DELETE FROM expense_categories WHERE code IN (:codes)',
      {
        replacements: {
          codes: expenseCategories.map((category) => category.code),
        },
      },
    );
  },
};
