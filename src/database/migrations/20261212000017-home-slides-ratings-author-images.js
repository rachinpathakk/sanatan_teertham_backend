'use strict';

const {
  uuidPrimaryKey,
  timestamps,
  foreignKey,
  addCheck,
  addEnumCheck,
  addIndex,
} = require('../utils/migration.helpers');

const PLACEMENTS = ['HERO', 'ABOUT'];

/**
 * Homepage content managed by staff, ratings and author pictures.
 *
 * home_slides: the homepage's managed images and text.
 *   - HERO: the auto-sliding hero, each slide with its own heading, text,
 *     background image and optional button.
 *   - ABOUT: photographs of the trust and its people for the "About" summary.
 *   Only active rows appear on the website, ordered by display_order. The
 *   table starts empty: nothing is seeded, and the website shows its own
 *   fallback until staff add slides.
 *
 * testimonials.rating: an optional 1-5 rating chosen by the person. Old rows
 * keep NULL (not rated), so averages count rated testimonials only.
 *
 * articles.author_media_id: an optional public picture of the author, shown
 * beside the byline.
 */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable(
        'home_slides',
        {
          id: uuidPrimaryKey(Sequelize),
          placement: {
            type: Sequelize.STRING(10),
            allowNull: false,
            defaultValue: 'HERO',
          },
          eyebrow: { type: Sequelize.STRING(120), allowNull: true },
          title: { type: Sequelize.STRING(150), allowNull: false },
          description: { type: Sequelize.STRING(600), allowNull: true },
          image_media_id: foreignKey(Sequelize, 'media', {
            allowNull: true,
            onDelete: 'SET NULL',
          }),
          cta_label: { type: Sequelize.STRING(60), allowNull: true },
          cta_link: { type: Sequelize.STRING(300), allowNull: true },
          display_order: {
            type: Sequelize.INTEGER,
            allowNull: false,
            defaultValue: 0,
          },
          is_active: {
            type: Sequelize.BOOLEAN,
            allowNull: false,
            defaultValue: true,
          },
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addEnumCheck(
        queryInterface,
        'home_slides',
        'placement',
        PLACEMENTS,
        transaction,
      );
      await addCheck(
        queryInterface,
        'home_slides',
        'home_slides_display_order_check',
        'display_order >= 0',
        transaction,
      );
      // A button needs both its label and where it goes.
      await addCheck(
        queryInterface,
        'home_slides',
        'home_slides_cta_check',
        '(cta_label IS NULL) = (cta_link IS NULL)',
        transaction,
      );
      await addIndex(
        queryInterface,
        'home_slides',
        ['placement', 'is_active', 'display_order'],
        transaction,
      );
      await addIndex(
        queryInterface,
        'home_slides',
        ['image_media_id'],
        transaction,
      );

      await queryInterface.addColumn(
        'testimonials',
        'rating',
        { type: Sequelize.SMALLINT, allowNull: true },
        { transaction },
      );
      await addCheck(
        queryInterface,
        'testimonials',
        'testimonials_rating_check',
        'rating IS NULL OR rating BETWEEN 1 AND 5',
        transaction,
      );

      await queryInterface.addColumn(
        'articles',
        'author_media_id',
        foreignKey(Sequelize, 'media', {
          allowNull: true,
          onDelete: 'SET NULL',
        }),
        { transaction },
      );
      await addIndex(
        queryInterface,
        'articles',
        ['author_media_id'],
        transaction,
      );
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.removeIndex(
        'articles',
        'articles_author_media_id_idx',
        { transaction },
      );
      await queryInterface.removeColumn('articles', 'author_media_id', {
        transaction,
      });
      await queryInterface.sequelize.query(
        'ALTER TABLE testimonials DROP CONSTRAINT IF EXISTS testimonials_rating_check',
        { transaction },
      );
      await queryInterface.removeColumn('testimonials', 'rating', {
        transaction,
      });
      await queryInterface.dropTable('home_slides', { transaction });
    });
  },
};
