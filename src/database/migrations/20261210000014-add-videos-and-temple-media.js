'use strict';

const {
  uuidPrimaryKey,
  timestamps,
  foreignKey,
  addCheck,
  addEnumCheck,
  addIndex,
} = require('../utils/migration.helpers');

const MEDIA_KINDS_BEFORE = ['IMAGE', 'DOCUMENT'];
const MEDIA_KINDS = [...MEDIA_KINDS_BEFORE, 'VIDEO'];
const EVENT_MEDIA_TYPES_BEFORE = [
  'BANNER',
  'PHOTO',
  'GALLERY',
  'PROMOTIONAL',
  'DOCUMENT',
];
const EVENT_MEDIA_TYPES = [...EVENT_MEDIA_TYPES_BEFORE, 'POSTER', 'VIDEO'];

async function replaceEnumCheck(
  queryInterface,
  table,
  column,
  values,
  transaction,
) {
  await queryInterface.sequelize.query(
    `ALTER TABLE "${table}" DROP CONSTRAINT "${table}_${column}_check"`,
    { transaction },
  );
  await addEnumCheck(queryInterface, table, column, values, transaction);
}

/**
 * Photo and video galleries.
 *   - media.kind gains VIDEO (MP4, WebM, QuickTime website videos).
 *   - event_media.media_type gains POSTER and VIDEO.
 *   - temple_media: the gallery of a temple. An item shows a file of the media
 *     library on the temple itself, or on one of the temple's facilities, or on
 *     one of its visitor policies (never both). Removing the temple, facility
 *     link or policy removes its gallery items; the files stay in the library.
 */
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await replaceEnumCheck(
        queryInterface,
        'media',
        'kind',
        MEDIA_KINDS,
        transaction,
      );
      await replaceEnumCheck(
        queryInterface,
        'event_media',
        'media_type',
        EVENT_MEDIA_TYPES,
        transaction,
      );

      await queryInterface.createTable(
        'temple_media',
        {
          id: uuidPrimaryKey(Sequelize),
          temple_id: foreignKey(Sequelize, 'temples', { onDelete: 'CASCADE' }),
          temple_facility_id: foreignKey(Sequelize, 'temple_facilities', {
            allowNull: true,
            onDelete: 'CASCADE',
          }),
          temple_policy_id: foreignKey(Sequelize, 'temple_policies', {
            allowNull: true,
            onDelete: 'CASCADE',
          }),
          media_id: foreignKey(Sequelize, 'media'),
          caption: { type: Sequelize.STRING(300), allowNull: true },
          display_order: {
            type: Sequelize.INTEGER,
            allowNull: false,
            defaultValue: 0,
          },
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addCheck(
        queryInterface,
        'temple_media',
        'temple_media_single_target_check',
        'temple_facility_id IS NULL OR temple_policy_id IS NULL',
        transaction,
      );
      await addCheck(
        queryInterface,
        'temple_media',
        'temple_media_display_order_check',
        'display_order >= 0',
        transaction,
      );
      // A file appears at most once per target (temple, facility or policy).
      await queryInterface.sequelize.query(
        `CREATE UNIQUE INDEX "temple_media_target_media_unique" ON "temple_media" (
           temple_id,
           COALESCE(temple_facility_id, '00000000-0000-0000-0000-000000000000'::uuid),
           COALESCE(temple_policy_id, '00000000-0000-0000-0000-000000000000'::uuid),
           media_id)`,
        { transaction },
      );
      await addIndex(
        queryInterface,
        'temple_media',
        ['temple_id', 'display_order'],
        transaction,
      );
      await addIndex(
        queryInterface,
        'temple_media',
        ['temple_facility_id'],
        transaction,
      );
      await addIndex(
        queryInterface,
        'temple_media',
        ['temple_policy_id'],
        transaction,
      );
      await addIndex(queryInterface, 'temple_media', ['media_id'], transaction);
    });
  },

  /**
   * Removes what only this migration allows, like dropping a table: the
   * galleries, POSTER/VIDEO event items and VIDEO library records. Video files
   * stay in storage (orphaned) and can be removed by hand. Fails (and changes
   * nothing) if another table still references a video.
   */
  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.dropTable('temple_media', { transaction });
      await queryInterface.sequelize.query(
        `DELETE FROM event_media WHERE media_type IN ('POSTER', 'VIDEO')`,
        {
          transaction,
        },
      );
      await queryInterface.sequelize.query(
        `DELETE FROM media WHERE kind = 'VIDEO'`,
        { transaction },
      );
      await replaceEnumCheck(
        queryInterface,
        'event_media',
        'media_type',
        EVENT_MEDIA_TYPES_BEFORE,
        transaction,
      );
      await replaceEnumCheck(
        queryInterface,
        'media',
        'kind',
        MEDIA_KINDS_BEFORE,
        transaction,
      );
    });
  },
};
