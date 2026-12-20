'use strict';

const {
  uuidPrimaryKey,
  timestamps,
  foreignKey,
  addCheck,
  addEnumCheck,
  addIndex,
} = require('../utils/migration.helpers');

/**
 * Metadata of every stored file. The bytes live in object storage
 * (@nestjs/storage: local disk in development, S3 in production), never in
 * PostgreSQL. Other tables reference files through media.id, so a file that is
 * in use cannot be deleted (ON DELETE RESTRICT on every referencing FK).
 */
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable(
        'media',
        {
          id: uuidPrimaryKey(Sequelize),
          // PUBLIC: website assets, served to anyone. PRIVATE: documents served
          // only through permission-checked endpoints.
          visibility: { type: Sequelize.STRING(10), allowNull: false },
          kind: { type: Sequelize.STRING(10), allowNull: false },
          storage_key: { type: Sequelize.STRING(1024), allowNull: false },
          original_filename: { type: Sequelize.STRING(255), allowNull: false },
          content_type: { type: Sequelize.STRING(100), allowNull: false },
          size_bytes: { type: Sequelize.INTEGER, allowNull: false },
          title: { type: Sequelize.STRING(200), allowNull: true },
          alt_text: { type: Sequelize.STRING(300), allowNull: true },
          uploaded_by: foreignKey(Sequelize, 'users', {
            allowNull: true,
            onDelete: 'SET NULL',
          }),
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addEnumCheck(
        queryInterface,
        'media',
        'visibility',
        ['PUBLIC', 'PRIVATE'],
        transaction,
      );
      await addEnumCheck(
        queryInterface,
        'media',
        'kind',
        ['IMAGE', 'DOCUMENT'],
        transaction,
      );
      await addCheck(
        queryInterface,
        'media',
        'media_size_bytes_check',
        'size_bytes > 0',
        transaction,
      );
      await addIndex(
        queryInterface,
        'media',
        ['visibility', 'storage_key'],
        transaction,
        { unique: true },
      );
      await addIndex(
        queryInterface,
        'media',
        ['visibility', 'kind', 'created_at'],
        transaction,
      );
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('media');
  },
};
