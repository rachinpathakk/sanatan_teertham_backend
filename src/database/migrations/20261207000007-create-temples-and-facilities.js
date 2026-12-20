'use strict';

const {
  uuidPrimaryKey,
  timestamps,
  foreignKey,
  addCheck,
  addEnumCheck,
  addIndex,
  SLUG_CHECK,
} = require('../utils/migration.helpers');

const PUBLICATION_STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'];
const TEMPLE_STATUSES = [
  'PLANNED',
  'UNDER_CONSTRUCTION',
  'ACTIVE',
  'UNDER_RENOVATION',
  'CLOSED',
];
const FACILITY_CATEGORIES = [
  'SPIRITUAL',
  'EDUCATION',
  'WELLNESS',
  'COMMUNITY',
  'ANIMAL_CARE',
  'NATURE',
  'ACCOMMODATION',
  'INFRASTRUCTURE',
];
const AVAILABILITY_STATUSES = [
  'PLANNED',
  'UNDER_DEVELOPMENT',
  'ACTIVE',
  'UNAVAILABLE',
];
const POLICY_CATEGORIES = [
  'MOBILE_PHONE',
  'DRESS_CODE',
  'CONDUCT',
  'CLEANLINESS',
  'DARSHAN',
  'SEPARATE_ARRANGEMENTS',
  'PHOTOGRAPHY',
  'ANIMAL_AND_POND_CARE',
  'SAFETY',
  'VISITOR_GUIDELINES',
  'OTHER',
];
const POLICY_STATUSES = ['DRAFT', 'ACTIVE', 'INACTIVE'];
const ACTIVITY_TYPES = [
  'BHAJAN',
  'KNOWLEDGE_SESSION',
  'RELIGIOUS_GATHERING',
  'YOGA',
  'MEDITATION',
  'DISCOURSE',
  'EDUCATION',
  'OTHER',
];
const RECURRENCE_TYPES = ['DAILY', 'WEEKLY'];
const SCHEDULE_STATUSES = ['ACTIVE', 'INACTIVE'];

const coordinates = (Sequelize) => ({
  latitude: { type: Sequelize.DECIMAL(9, 6), allowNull: true },
  longitude: { type: Sequelize.DECIMAL(9, 6), allowNull: true },
});

async function addCoordinateChecks(queryInterface, table, transaction) {
  await addCheck(
    queryInterface,
    table,
    `${table}_coordinates_check`,
    '(latitude IS NULL) = (longitude IS NULL) AND (latitude IS NULL OR (latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180))',
    transaction,
  );
}

/**
 * Temples and the configurable facility system:
 *   facilities (master catalogue) M:N temples through temple_facilities,
 *   plus per-temple policies and recurring schedules. Facilities are rows,
 *   not boolean columns on temples, so new ones need no schema change.
 */
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable(
        'temples',
        {
          id: uuidPrimaryKey(Sequelize),
          name: { type: Sequelize.STRING(200), allowNull: false },
          slug: { type: Sequelize.STRING(200), allowNull: false },
          description: { type: Sequelize.TEXT, allowNull: true },
          address_line1: { type: Sequelize.STRING(255), allowNull: false },
          address_line2: { type: Sequelize.STRING(255), allowNull: true },
          city: { type: Sequelize.STRING(100), allowNull: false },
          district: { type: Sequelize.STRING(100), allowNull: true },
          state: { type: Sequelize.STRING(100), allowNull: false },
          country: { type: Sequelize.STRING(100), allowNull: false },
          postal_code: { type: Sequelize.STRING(20), allowNull: true },
          ...coordinates(Sequelize),
          status: {
            type: Sequelize.STRING(30),
            allowNull: false,
            defaultValue: 'PLANNED',
          },
          contact_phone: { type: Sequelize.STRING(32), allowNull: true },
          contact_email: { type: Sequelize.STRING(254), allowNull: true },
          main_image_media_id: foreignKey(Sequelize, 'media', {
            allowNull: true,
          }),
          publication_status: {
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
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addIndex(queryInterface, 'temples', ['slug'], transaction, {
        unique: true,
      });
      await addCheck(
        queryInterface,
        'temples',
        'temples_slug_format_check',
        SLUG_CHECK(),
        transaction,
      );
      await addEnumCheck(
        queryInterface,
        'temples',
        'status',
        TEMPLE_STATUSES,
        transaction,
      );
      await addEnumCheck(
        queryInterface,
        'temples',
        'publication_status',
        PUBLICATION_STATUSES,
        transaction,
      );
      await addCheck(
        queryInterface,
        'temples',
        'temples_published_at_check',
        "publication_status <> 'PUBLISHED' OR published_at IS NOT NULL",
        transaction,
      );
      await addCoordinateChecks(queryInterface, 'temples', transaction);
      await addIndex(
        queryInterface,
        'temples',
        ['publication_status', 'name'],
        transaction,
      );
      await addIndex(
        queryInterface,
        'temples',
        ['state', 'district', 'city'],
        transaction,
      );

      await queryInterface.createTable(
        'facilities',
        {
          id: uuidPrimaryKey(Sequelize),
          code: { type: Sequelize.STRING(60), allowNull: false },
          name: { type: Sequelize.STRING(150), allowNull: false },
          category: { type: Sequelize.STRING(20), allowNull: false },
          description: { type: Sequelize.TEXT, allowNull: true },
          is_active: {
            type: Sequelize.BOOLEAN,
            allowNull: false,
            defaultValue: true,
          },
          display_order: {
            type: Sequelize.INTEGER,
            allowNull: false,
            defaultValue: 0,
          },
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addIndex(queryInterface, 'facilities', ['code'], transaction, {
        unique: true,
      });
      await addIndex(
        queryInterface,
        'facilities',
        ['category', 'name'],
        transaction,
        { unique: true },
      );
      await addCheck(
        queryInterface,
        'facilities',
        'facilities_code_format_check',
        "code ~ '^[A-Z][A-Z0-9_]*$'",
        transaction,
      );
      await addEnumCheck(
        queryInterface,
        'facilities',
        'category',
        FACILITY_CATEGORIES,
        transaction,
      );

      await queryInterface.createTable(
        'temple_facilities',
        {
          id: uuidPrimaryKey(Sequelize),
          temple_id: foreignKey(Sequelize, 'temples', { onDelete: 'CASCADE' }),
          facility_id: foreignKey(Sequelize, 'facilities'),
          availability_status: {
            type: Sequelize.STRING(20),
            allowNull: false,
            defaultValue: 'PLANNED',
          },
          description: { type: Sequelize.TEXT, allowNull: true },
          operating_hours: { type: Sequelize.STRING(255), allowNull: true },
          capacity: { type: Sequelize.INTEGER, allowNull: true },
          start_date: { type: Sequelize.DATEONLY, allowNull: true },
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addIndex(
        queryInterface,
        'temple_facilities',
        ['temple_id', 'facility_id'],
        transaction,
        { unique: true },
      );
      await addIndex(
        queryInterface,
        'temple_facilities',
        ['facility_id', 'availability_status'],
        transaction,
      );
      await addEnumCheck(
        queryInterface,
        'temple_facilities',
        'availability_status',
        AVAILABILITY_STATUSES,
        transaction,
      );
      await addCheck(
        queryInterface,
        'temple_facilities',
        'temple_facilities_capacity_check',
        'capacity IS NULL OR capacity > 0',
        transaction,
      );

      await queryInterface.createTable(
        'temple_policies',
        {
          id: uuidPrimaryKey(Sequelize),
          temple_id: foreignKey(Sequelize, 'temples', { onDelete: 'CASCADE' }),
          title: { type: Sequelize.STRING(200), allowNull: false },
          description: { type: Sequelize.TEXT, allowNull: false },
          policy_category: { type: Sequelize.STRING(30), allowNull: false },
          status: {
            type: Sequelize.STRING(10),
            allowNull: false,
            defaultValue: 'DRAFT',
          },
          effective_from: { type: Sequelize.DATEONLY, allowNull: true },
          display_order: {
            type: Sequelize.INTEGER,
            allowNull: false,
            defaultValue: 0,
          },
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addEnumCheck(
        queryInterface,
        'temple_policies',
        'policy_category',
        POLICY_CATEGORIES,
        transaction,
      );
      await addEnumCheck(
        queryInterface,
        'temple_policies',
        'status',
        POLICY_STATUSES,
        transaction,
      );
      await addIndex(
        queryInterface,
        'temple_policies',
        ['temple_id', 'status', 'display_order'],
        transaction,
      );

      await queryInterface.createTable(
        'temple_schedules',
        {
          id: uuidPrimaryKey(Sequelize),
          temple_id: foreignKey(Sequelize, 'temples', { onDelete: 'CASCADE' }),
          facility_id: foreignKey(Sequelize, 'facilities', { allowNull: true }),
          title: { type: Sequelize.STRING(200), allowNull: false },
          description: { type: Sequelize.TEXT, allowNull: true },
          activity_type: { type: Sequelize.STRING(30), allowNull: false },
          recurrence_type: { type: Sequelize.STRING(10), allowNull: false },
          // ISO-8601 weekday: 1 = Monday … 7 = Sunday. Required for WEEKLY only.
          day_of_week: { type: Sequelize.SMALLINT, allowNull: true },
          // Local time at the temple.
          start_time: { type: Sequelize.TIME, allowNull: false },
          end_time: { type: Sequelize.TIME, allowNull: true },
          valid_from: { type: Sequelize.DATEONLY, allowNull: true },
          valid_until: { type: Sequelize.DATEONLY, allowNull: true },
          status: {
            type: Sequelize.STRING(10),
            allowNull: false,
            defaultValue: 'ACTIVE',
          },
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addEnumCheck(
        queryInterface,
        'temple_schedules',
        'activity_type',
        ACTIVITY_TYPES,
        transaction,
      );
      await addEnumCheck(
        queryInterface,
        'temple_schedules',
        'recurrence_type',
        RECURRENCE_TYPES,
        transaction,
      );
      await addEnumCheck(
        queryInterface,
        'temple_schedules',
        'status',
        SCHEDULE_STATUSES,
        transaction,
      );
      await addCheck(
        queryInterface,
        'temple_schedules',
        'temple_schedules_day_of_week_check',
        "(recurrence_type = 'WEEKLY' AND day_of_week BETWEEN 1 AND 7) OR (recurrence_type = 'DAILY' AND day_of_week IS NULL)",
        transaction,
      );
      await addCheck(
        queryInterface,
        'temple_schedules',
        'temple_schedules_times_check',
        'end_time IS NULL OR end_time > start_time',
        transaction,
      );
      await addCheck(
        queryInterface,
        'temple_schedules',
        'temple_schedules_validity_check',
        'valid_until IS NULL OR valid_from IS NULL OR valid_until >= valid_from',
        transaction,
      );
      await addIndex(
        queryInterface,
        'temple_schedules',
        ['temple_id', 'status', 'day_of_week', 'start_time'],
        transaction,
      );
      await addIndex(
        queryInterface,
        'temple_schedules',
        ['facility_id'],
        transaction,
      );
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.dropTable('temple_schedules', { transaction });
      await queryInterface.dropTable('temple_policies', { transaction });
      await queryInterface.dropTable('temple_facilities', { transaction });
      await queryInterface.dropTable('facilities', { transaction });
      await queryInterface.dropTable('temples', { transaction });
    });
  },
};
