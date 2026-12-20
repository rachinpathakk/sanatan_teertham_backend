'use strict';

const {
  uuidPrimaryKey,
  timestamps,
  foreignKey,
  addCheck,
  addEnumCheck,
  addIndex,
} = require('../utils/migration.helpers');

const TRUSTEE_STATUSES = ['ACTIVE', 'INACTIVE'];
const DOCUMENT_TYPES = [
  'TRUST_DEED',
  'REGISTRATION_CERTIFICATE',
  'PAN_CARD',
  'TAX_EXEMPTION_12A',
  'TAX_EXEMPTION_80G',
  'FCRA_CERTIFICATE',
  'BYLAWS',
  'BOARD_RESOLUTION',
  'MEETING_MINUTES',
  'AUDIT_REPORT',
  'ANNUAL_REPORT',
  'APPOINTMENT_LETTER',
  'LAND_RECORD',
  'AGREEMENT',
  'OTHER',
];
const DOCUMENT_STATUSES = ['ACTIVE', 'ARCHIVED'];

/**
 * Governance: trustees (NOT login users: no link to `users`), their terms of
 * office, and official trust documents (files in the private storage disk).
 * Governance history is never cascaded away: RESTRICT everywhere.
 */
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable(
        'trustees',
        {
          id: uuidPrimaryKey(Sequelize),
          full_name: { type: Sequelize.STRING(200), allowNull: false },
          designation: { type: Sequelize.STRING(150), allowNull: false },
          email: { type: Sequelize.STRING(254), allowNull: true },
          phone: { type: Sequelize.STRING(32), allowNull: true },
          address: { type: Sequelize.TEXT, allowNull: true },
          occupation: { type: Sequelize.STRING(150), allowNull: true },
          professional_background: { type: Sequelize.TEXT, allowNull: true },
          photo_media_id: foreignKey(Sequelize, 'media', { allowNull: true }),
          appointment_date: { type: Sequelize.DATEONLY, allowNull: false },
          status: {
            type: Sequelize.STRING(10),
            allowNull: false,
            defaultValue: 'ACTIVE',
          },
          display_order: {
            type: Sequelize.INTEGER,
            allowNull: false,
            defaultValue: 0,
          },
          created_by: foreignKey(Sequelize, 'users', {
            allowNull: true,
            onDelete: 'SET NULL',
          }),
          updated_by: foreignKey(Sequelize, 'users', {
            allowNull: true,
            onDelete: 'SET NULL',
          }),
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addEnumCheck(
        queryInterface,
        'trustees',
        'status',
        TRUSTEE_STATUSES,
        transaction,
      );
      await addCheck(
        queryInterface,
        'trustees',
        'trustees_email_lowercase_check',
        'email = lower(email)',
        transaction,
      );
      await addIndex(
        queryInterface,
        'trustees',
        ['status', 'display_order'],
        transaction,
      );

      await queryInterface.createTable(
        'trustee_terms',
        {
          id: uuidPrimaryKey(Sequelize),
          trustee_id: foreignKey(Sequelize, 'trustees'),
          designation: { type: Sequelize.STRING(150), allowNull: false },
          start_date: { type: Sequelize.DATEONLY, allowNull: false },
          end_date: { type: Sequelize.DATEONLY, allowNull: true },
          notes: { type: Sequelize.TEXT, allowNull: true },
          created_by: foreignKey(Sequelize, 'users', {
            allowNull: true,
            onDelete: 'SET NULL',
          }),
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addCheck(
        queryInterface,
        'trustee_terms',
        'trustee_terms_dates_check',
        'end_date IS NULL OR end_date >= start_date',
        transaction,
      );
      await addIndex(
        queryInterface,
        'trustee_terms',
        ['trustee_id', 'start_date'],
        transaction,
      );

      await queryInterface.createTable(
        'trust_documents',
        {
          id: uuidPrimaryKey(Sequelize),
          trustee_id: foreignKey(Sequelize, 'trustees', { allowNull: true }),
          title: { type: Sequelize.STRING(200), allowNull: false },
          document_type: { type: Sequelize.STRING(40), allowNull: false },
          description: { type: Sequelize.TEXT, allowNull: true },
          reference_number: { type: Sequelize.STRING(100), allowNull: true },
          issued_on: { type: Sequelize.DATEONLY, allowNull: true },
          valid_until: { type: Sequelize.DATEONLY, allowNull: true },
          // The stored file (private disk); its storage key is in media.
          media_id: foreignKey(Sequelize, 'media'),
          status: {
            type: Sequelize.STRING(10),
            allowNull: false,
            defaultValue: 'ACTIVE',
          },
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
        'trust_documents',
        'document_type',
        DOCUMENT_TYPES,
        transaction,
      );
      await addEnumCheck(
        queryInterface,
        'trust_documents',
        'status',
        DOCUMENT_STATUSES,
        transaction,
      );
      await addCheck(
        queryInterface,
        'trust_documents',
        'trust_documents_validity_check',
        'valid_until IS NULL OR issued_on IS NULL OR valid_until >= issued_on',
        transaction,
      );
      await addIndex(
        queryInterface,
        'trust_documents',
        ['document_type', 'status'],
        transaction,
      );
      await addIndex(
        queryInterface,
        'trust_documents',
        ['trustee_id'],
        transaction,
      );
      await addIndex(
        queryInterface,
        'trust_documents',
        ['media_id'],
        transaction,
        { unique: true },
      );
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.dropTable('trust_documents', { transaction });
      await queryInterface.dropTable('trustee_terms', { transaction });
      await queryInterface.dropTable('trustees', { transaction });
    });
  },
};
