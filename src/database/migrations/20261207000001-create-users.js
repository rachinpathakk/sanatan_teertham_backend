'use strict';

const ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'TEMPLE_MANAGER',
  'CONTENT_MANAGER',
  'USER',
];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable(
        'users',
        {
          id: { type: Sequelize.UUID, primaryKey: true, allowNull: false },
          email: { type: Sequelize.STRING(255), allowNull: false },
          password_hash: { type: Sequelize.STRING(255), allowNull: false },
          first_name: { type: Sequelize.STRING(100), allowNull: false },
          last_name: { type: Sequelize.STRING(100), allowNull: true },
          role: {
            type: Sequelize.ENUM(...ROLES),
            allowNull: false,
            defaultValue: 'USER',
          },
          is_active: {
            type: Sequelize.BOOLEAN,
            allowNull: false,
            defaultValue: true,
          },
          last_login_at: { type: Sequelize.DATE, allowNull: true },
          created_at: {
            type: Sequelize.DATE,
            allowNull: false,
            defaultValue: Sequelize.fn('now'),
          },
          updated_at: {
            type: Sequelize.DATE,
            allowNull: false,
            defaultValue: Sequelize.fn('now'),
          },
        },
        { transaction },
      );

      await queryInterface.addConstraint('users', {
        type: 'unique',
        fields: ['email'],
        name: 'users_email_unique',
        transaction,
      });
      // The application stores emails lower-cased; enforce it so the unique
      // constraint is effectively case-insensitive.
      await queryInterface.sequelize.query(
        'ALTER TABLE users ADD CONSTRAINT users_email_lowercase_check CHECK (email = lower(email));',
        { transaction },
      );
      await queryInterface.addIndex('users', ['role'], {
        name: 'users_role_idx',
        transaction,
      });
      await queryInterface.addIndex('users', ['created_at', 'id'], {
        name: 'users_created_at_id_idx',
        transaction,
      });
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.dropTable('users', { transaction });
      await queryInterface.sequelize.query(
        'DROP TYPE IF EXISTS "enum_users_role";',
        { transaction },
      );
    });
  },
};
