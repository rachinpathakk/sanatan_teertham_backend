'use strict';

const {
  uuidPrimaryKey,
  timestamps,
  foreignKey,
  addCheck,
  addEnumCheck,
  addIndex,
} = require('../utils/migration.helpers');

const INQUIRY_STATUSES = ['NEW', 'IN_PROGRESS', 'RESPONDED', 'CLOSED'];
const COMPLAINT_CATEGORIES = [
  'CLEANLINESS',
  'CONDUCT',
  'FACILITIES',
  'DARSHAN',
  'EVENTS',
  'DONATIONS',
  'STAFF',
  'SAFETY',
  'OTHER',
];
const COMPLAINT_STATUSES = [
  'SUBMITTED',
  'UNDER_REVIEW',
  'IN_PROGRESS',
  'RESOLVED',
  'CLOSED',
  'REJECTED',
];

/**
 * Contact-form submissions and complaints/grievances. Both contain personal
 * data and are readable only with the matching permissions; the public API can
 * create them, and look up a complaint's status by number + email, nothing more.
 */
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable(
        'contact_inquiries',
        {
          id: uuidPrimaryKey(Sequelize),
          name: { type: Sequelize.STRING(200), allowNull: false },
          email: { type: Sequelize.STRING(254), allowNull: false },
          phone: { type: Sequelize.STRING(32), allowNull: true },
          subject: { type: Sequelize.STRING(200), allowNull: false },
          message: { type: Sequelize.TEXT, allowNull: false },
          status: {
            type: Sequelize.STRING(15),
            allowNull: false,
            defaultValue: 'NEW',
          },
          internal_notes: { type: Sequelize.TEXT, allowNull: true },
          handled_by: foreignKey(Sequelize, 'users', {
            allowNull: true,
            onDelete: 'SET NULL',
          }),
          responded_at: { type: Sequelize.DATE, allowNull: true },
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addEnumCheck(
        queryInterface,
        'contact_inquiries',
        'status',
        INQUIRY_STATUSES,
        transaction,
      );
      await addCheck(
        queryInterface,
        'contact_inquiries',
        'contact_inquiries_email_lowercase_check',
        'email = lower(email)',
        transaction,
      );
      await addIndex(
        queryInterface,
        'contact_inquiries',
        ['status', 'created_at'],
        transaction,
      );

      await queryInterface.createTable(
        'complaints',
        {
          id: uuidPrimaryKey(Sequelize),
          complaint_number: { type: Sequelize.STRING(32), allowNull: false },
          complainant_name: { type: Sequelize.STRING(200), allowNull: false },
          email: { type: Sequelize.STRING(254), allowNull: true },
          phone: { type: Sequelize.STRING(32), allowNull: true },
          temple_id: foreignKey(Sequelize, 'temples', {
            allowNull: true,
            onDelete: 'SET NULL',
          }),
          category: { type: Sequelize.STRING(20), allowNull: false },
          subject: { type: Sequelize.STRING(200), allowNull: false },
          description: { type: Sequelize.TEXT, allowNull: false },
          status: {
            type: Sequelize.STRING(15),
            allowNull: false,
            defaultValue: 'SUBMITTED',
          },
          assigned_to: foreignKey(Sequelize, 'users', {
            allowNull: true,
            onDelete: 'SET NULL',
          }),
          resolution_notes: { type: Sequelize.TEXT, allowNull: true },
          resolved_at: { type: Sequelize.DATE, allowNull: true },
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addIndex(
        queryInterface,
        'complaints',
        ['complaint_number'],
        transaction,
        { unique: true },
      );
      await addEnumCheck(
        queryInterface,
        'complaints',
        'category',
        COMPLAINT_CATEGORIES,
        transaction,
      );
      await addEnumCheck(
        queryInterface,
        'complaints',
        'status',
        COMPLAINT_STATUSES,
        transaction,
      );
      await addCheck(
        queryInterface,
        'complaints',
        'complaints_contact_check',
        'email IS NOT NULL OR phone IS NOT NULL',
        transaction,
      );
      await addCheck(
        queryInterface,
        'complaints',
        'complaints_email_lowercase_check',
        'email = lower(email)',
        transaction,
      );
      await addIndex(
        queryInterface,
        'complaints',
        ['status', 'created_at'],
        transaction,
      );
      await addIndex(queryInterface, 'complaints', ['temple_id'], transaction);
      await addIndex(
        queryInterface,
        'complaints',
        ['assigned_to'],
        transaction,
      );
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.dropTable('complaints', { transaction });
      await queryInterface.dropTable('contact_inquiries', { transaction });
    });
  },
};
