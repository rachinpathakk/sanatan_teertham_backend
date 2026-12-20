'use strict';

const {
  uuidPrimaryKey,
  createdAt,
  timestamps,
  foreignKey,
  addCheck,
  addEnumCheck,
  addIndex,
  SLUG_CHECK,
} = require('../utils/migration.helpers');

const PUBLICATION_STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'];
const PAGE_TYPES = ['STANDARD', 'HOME'];
const ARTICLE_TYPES = ['ARTICLE', 'ANNOUNCEMENT', 'EDUCATIONAL'];

/**
 * Website content: static pages (one of them the homepage), articles,
 * announcements and Sanatan Dharma educational content, with categories
 * (M:N through article_categories). Images are media references.
 */
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const seoAndPublication = {
        seo_title: { type: Sequelize.STRING(150), allowNull: true },
        seo_description: { type: Sequelize.STRING(320), allowNull: true },
        featured_image_media_id: foreignKey(Sequelize, 'media', {
          allowNull: true,
        }),
        status: {
          type: Sequelize.STRING(10),
          allowNull: false,
          defaultValue: 'DRAFT',
        },
        published_at: { type: Sequelize.DATE, allowNull: true },
        created_by: foreignKey(Sequelize, 'users', {
          allowNull: true,
          onDelete: 'SET NULL',
        }),
        updated_by: foreignKey(Sequelize, 'users', {
          allowNull: true,
          onDelete: 'SET NULL',
        }),
      };

      await queryInterface.createTable(
        'pages',
        {
          id: uuidPrimaryKey(Sequelize),
          title: { type: Sequelize.STRING(200), allowNull: false },
          slug: { type: Sequelize.STRING(200), allowNull: false },
          page_type: {
            type: Sequelize.STRING(10),
            allowNull: false,
            defaultValue: 'STANDARD',
          },
          summary: { type: Sequelize.STRING(500), allowNull: true },
          content: { type: Sequelize.TEXT, allowNull: false },
          ...seoAndPublication,
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addIndex(queryInterface, 'pages', ['slug'], transaction, {
        unique: true,
      });
      await addCheck(
        queryInterface,
        'pages',
        'pages_slug_format_check',
        SLUG_CHECK(),
        transaction,
      );
      await addEnumCheck(
        queryInterface,
        'pages',
        'page_type',
        PAGE_TYPES,
        transaction,
      );
      await addEnumCheck(
        queryInterface,
        'pages',
        'status',
        PUBLICATION_STATUSES,
        transaction,
      );
      await addCheck(
        queryInterface,
        'pages',
        'pages_published_at_check',
        "status <> 'PUBLISHED' OR published_at IS NOT NULL",
        transaction,
      );
      // Exactly one page can be the homepage.
      await addIndex(queryInterface, 'pages', ['page_type'], transaction, {
        unique: true,
        where: { page_type: 'HOME' },
        name: 'pages_single_homepage_unique',
      });

      await queryInterface.createTable(
        'categories',
        {
          id: uuidPrimaryKey(Sequelize),
          name: { type: Sequelize.STRING(100), allowNull: false },
          slug: { type: Sequelize.STRING(120), allowNull: false },
          description: { type: Sequelize.TEXT, allowNull: true },
          display_order: {
            type: Sequelize.INTEGER,
            allowNull: false,
            defaultValue: 0,
          },
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addIndex(queryInterface, 'categories', ['slug'], transaction, {
        unique: true,
      });
      await addIndex(queryInterface, 'categories', ['name'], transaction, {
        unique: true,
      });
      await addCheck(
        queryInterface,
        'categories',
        'categories_slug_format_check',
        SLUG_CHECK(),
        transaction,
      );

      await queryInterface.createTable(
        'articles',
        {
          id: uuidPrimaryKey(Sequelize),
          title: { type: Sequelize.STRING(200), allowNull: false },
          slug: { type: Sequelize.STRING(200), allowNull: false },
          article_type: {
            type: Sequelize.STRING(15),
            allowNull: false,
            defaultValue: 'ARTICLE',
          },
          excerpt: { type: Sequelize.STRING(500), allowNull: true },
          content: { type: Sequelize.TEXT, allowNull: false },
          ...seoAndPublication,
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addIndex(queryInterface, 'articles', ['slug'], transaction, {
        unique: true,
      });
      await addCheck(
        queryInterface,
        'articles',
        'articles_slug_format_check',
        SLUG_CHECK(),
        transaction,
      );
      await addEnumCheck(
        queryInterface,
        'articles',
        'article_type',
        ARTICLE_TYPES,
        transaction,
      );
      await addEnumCheck(
        queryInterface,
        'articles',
        'status',
        PUBLICATION_STATUSES,
        transaction,
      );
      await addCheck(
        queryInterface,
        'articles',
        'articles_published_at_check',
        "status <> 'PUBLISHED' OR published_at IS NOT NULL",
        transaction,
      );
      await addIndex(
        queryInterface,
        'articles',
        ['status', 'published_at'],
        transaction,
      );
      await addIndex(
        queryInterface,
        'articles',
        ['article_type', 'status'],
        transaction,
      );

      await queryInterface.createTable(
        'article_categories',
        {
          id: uuidPrimaryKey(Sequelize),
          article_id: foreignKey(Sequelize, 'articles', {
            onDelete: 'CASCADE',
          }),
          category_id: foreignKey(Sequelize, 'categories', {
            onDelete: 'CASCADE',
          }),
          ...createdAt(Sequelize),
        },
        { transaction },
      );
      await addIndex(
        queryInterface,
        'article_categories',
        ['article_id', 'category_id'],
        transaction,
        { unique: true },
      );
      await addIndex(
        queryInterface,
        'article_categories',
        ['category_id'],
        transaction,
      );
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.dropTable('article_categories', { transaction });
      await queryInterface.dropTable('articles', { transaction });
      await queryInterface.dropTable('categories', { transaction });
      await queryInterface.dropTable('pages', { transaction });
    });
  },
};
