'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable(
        'refresh_tokens',
        {
          id: { type: Sequelize.UUID, primaryKey: true, allowNull: false },
          user_id: {
            type: Sequelize.UUID,
            allowNull: false,
            references: { model: 'users', key: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'CASCADE',
          },
          family_id: { type: Sequelize.UUID, allowNull: false },
          token_hash: { type: Sequelize.STRING(64), allowNull: false },
          expires_at: { type: Sequelize.DATE, allowNull: false },
          revoked_at: { type: Sequelize.DATE, allowNull: true },
          replaced_by_token_id: { type: Sequelize.UUID, allowNull: true },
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

      await queryInterface.addConstraint('refresh_tokens', {
        type: 'unique',
        fields: ['token_hash'],
        name: 'refresh_tokens_token_hash_unique',
        transaction,
      });
      // "Revoke all for user" and "revoke family" both filter on active rows.
      await queryInterface.addIndex('refresh_tokens', ['user_id'], {
        name: 'refresh_tokens_user_id_idx',
        transaction,
      });
      await queryInterface.addIndex('refresh_tokens', ['family_id'], {
        name: 'refresh_tokens_family_id_idx',
        transaction,
      });
      // Housekeeping job deletes by expiry.
      await queryInterface.addIndex('refresh_tokens', ['expires_at'], {
        name: 'refresh_tokens_expires_at_idx',
        transaction,
      });
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('refresh_tokens');
  },
};
