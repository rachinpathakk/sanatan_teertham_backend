'use strict';

const {
  uuidPrimaryKey,
  timestamps,
  foreignKey,
  addCheck,
  addEnumCheck,
  addIndex,
} = require('../utils/migration.helpers');

const ARTICLE_SECTIONS = ['NEWS', 'INSIGHT'];
const MODERATION_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'];
const TESTIMONIAL_CONTEXTS = [
  'VISITOR_EXPERIENCE',
  'SEVA',
  'TEMPLE_ACTIVITIES',
  'MISSION_SUPPORT',
  'SPIRITUAL_REFLECTION',
  'COMMUNITY',
  'OTHER',
];

/**
 * Website sections for articles, and testimonials.
 *
 * Articles gain:
 *   - section: NEWS (News & Updates) or INSIGHT (Insights & Stories). Existing
 *     EDUCATIONAL articles become INSIGHT; everything else stays NEWS, which is
 *     where it was shown before.
 *   - is_featured: picked for the homepage and the top of each listing.
 *   - author_name: optional byline shown publicly.
 *
 * testimonials: experiences submitted by visitors (or entered by staff from a
 * written submission). Nothing is public until staff APPROVE it and it carries
 * consent_to_publish = true and a published_at; the CHECKs enforce that an
 * approved, published row always has consent. The submitter's email is
 * optional, staff-only, and only for follow-up questions.
 */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.addColumn(
        'articles',
        'section',
        { type: Sequelize.STRING(10), allowNull: false, defaultValue: 'NEWS' },
        { transaction },
      );
      await queryInterface.addColumn(
        'articles',
        'is_featured',
        { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
        { transaction },
      );
      await queryInterface.addColumn(
        'articles',
        'author_name',
        { type: Sequelize.STRING(120), allowNull: true },
        { transaction },
      );
      await addEnumCheck(
        queryInterface,
        'articles',
        'section',
        ARTICLE_SECTIONS,
        transaction,
      );
      await queryInterface.sequelize.query(
        "UPDATE articles SET section = 'INSIGHT' WHERE article_type = 'EDUCATIONAL'",
        { transaction },
      );
      await addIndex(
        queryInterface,
        'articles',
        ['section', 'status', 'published_at'],
        transaction,
      );

      await queryInterface.createTable(
        'testimonials',
        {
          id: uuidPrimaryKey(Sequelize),
          display_name: { type: Sequelize.STRING(100), allowNull: false },
          title: { type: Sequelize.STRING(150), allowNull: true },
          content: { type: Sequelize.TEXT, allowNull: false },
          location: { type: Sequelize.STRING(100), allowNull: true },
          context: { type: Sequelize.STRING(25), allowNull: true },
          relationship: { type: Sequelize.STRING(150), allowNull: true },
          profile_media_id: foreignKey(Sequelize, 'media', {
            allowNull: true,
            onDelete: 'SET NULL',
          }),
          submitter_email: { type: Sequelize.STRING(254), allowNull: true },
          consent_to_publish: {
            type: Sequelize.BOOLEAN,
            allowNull: false,
            defaultValue: false,
          },
          moderation_status: {
            type: Sequelize.STRING(10),
            allowNull: false,
            defaultValue: 'PENDING',
          },
          moderation_note: { type: Sequelize.TEXT, allowNull: true },
          moderated_by: foreignKey(Sequelize, 'users', {
            allowNull: true,
            onDelete: 'SET NULL',
          }),
          moderated_at: { type: Sequelize.DATE, allowNull: true },
          is_featured: {
            type: Sequelize.BOOLEAN,
            allowNull: false,
            defaultValue: false,
          },
          display_order: {
            type: Sequelize.INTEGER,
            allowNull: false,
            defaultValue: 0,
          },
          submitted_at: {
            type: Sequelize.DATE,
            allowNull: false,
            defaultValue: Sequelize.fn('now'),
          },
          published_at: { type: Sequelize.DATE, allowNull: true },
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addEnumCheck(
        queryInterface,
        'testimonials',
        'moderation_status',
        MODERATION_STATUSES,
        transaction,
      );
      await addCheck(
        queryInterface,
        'testimonials',
        'testimonials_context_check',
        `context IS NULL OR context IN (${TESTIMONIAL_CONTEXTS.map((c) => `'${c}'`).join(', ')})`,
        transaction,
      );
      await addCheck(
        queryInterface,
        'testimonials',
        'testimonials_display_order_check',
        'display_order >= 0',
        transaction,
      );
      // Published means approved, with consent; featured means published.
      await addCheck(
        queryInterface,
        'testimonials',
        'testimonials_published_check',
        "published_at IS NULL OR (moderation_status = 'APPROVED' AND consent_to_publish)",
        transaction,
      );
      await addCheck(
        queryInterface,
        'testimonials',
        'testimonials_featured_check',
        'NOT is_featured OR published_at IS NOT NULL',
        transaction,
      );
      await addIndex(
        queryInterface,
        'testimonials',
        ['moderation_status', 'submitted_at'],
        transaction,
      );
      await addIndex(
        queryInterface,
        'testimonials',
        ['published_at', 'is_featured', 'display_order'],
        transaction,
      );
      await addIndex(
        queryInterface,
        'testimonials',
        ['profile_media_id'],
        transaction,
      );
      await addIndex(
        queryInterface,
        'testimonials',
        ['moderated_by'],
        transaction,
      );
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.dropTable('testimonials', { transaction });
      await queryInterface.sequelize.query(
        'ALTER TABLE articles DROP CONSTRAINT IF EXISTS articles_section_check',
        {
          transaction,
        },
      );
      await queryInterface.removeIndex(
        'articles',
        'articles_section_status_published_at_idx',
        { transaction },
      );
      await queryInterface.removeColumn('articles', 'author_name', {
        transaction,
      });
      await queryInterface.removeColumn('articles', 'is_featured', {
        transaction,
      });
      await queryInterface.removeColumn('articles', 'section', { transaction });
    });
  },
};
