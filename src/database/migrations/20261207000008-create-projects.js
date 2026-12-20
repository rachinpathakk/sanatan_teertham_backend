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
const PROJECT_TYPES = [
  'NEW_TEMPLE',
  'TEMPLE_RENOVATION',
  'FACILITY_DEVELOPMENT',
  'LAND_ACQUISITION',
  'MAINTENANCE',
  'OTHER',
];
const PROJECT_STATUSES = [
  'PLANNING',
  'LAND_IDENTIFICATION',
  'LEGAL_DUE_DILIGENCE',
  'LAND_ACQUIRED',
  'PERMISSIONS',
  'CONSTRUCTION',
  'COMPLETED',
  'MAINTENANCE',
];
const LAND_UNITS = [
  'SQUARE_FEET',
  'SQUARE_METRE',
  'ACRE',
  'HECTARE',
  'CENT',
  'GUNTHA',
  'BIGHA',
];
const OWNERSHIP_STATUSES = [
  'IDENTIFIED',
  'UNDER_NEGOTIATION',
  'AGREEMENT_SIGNED',
  'ACQUIRED',
  'DROPPED',
];
const LEGAL_STATUSES = [
  'NOT_STARTED',
  'IN_PROGRESS',
  'VERIFIED',
  'ISSUES_FOUND',
];
const MILESTONE_STATUSES = [
  'PENDING',
  'IN_PROGRESS',
  'COMPLETED',
  'DELAYED',
  'CANCELLED',
];
const PRINCIPLE_STATUSES = ['ACTIVE', 'INACTIVE'];

/**
 * Temple development projects: land parcels, milestones, progress updates
 * (with media attachments) and the organisation's reusable design principles
 * linked to projects.
 *
 * "Planned" is never "done": a parcel can only be ACQUIRED once its legal
 * verification is VERIFIED (CHECK below), and the service only lets a project
 * reach LAND_ACQUIRED when at least one parcel is ACQUIRED.
 */
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable(
        'projects',
        {
          id: uuidPrimaryKey(Sequelize),
          temple_id: foreignKey(Sequelize, 'temples', { allowNull: true }),
          name: { type: Sequelize.STRING(200), allowNull: false },
          slug: { type: Sequelize.STRING(200), allowNull: false },
          description: { type: Sequelize.TEXT, allowNull: true },
          project_type: { type: Sequelize.STRING(30), allowNull: false },
          status: {
            type: Sequelize.STRING(30),
            allowNull: false,
            defaultValue: 'PLANNING',
          },
          planned_start_date: { type: Sequelize.DATEONLY, allowNull: true },
          expected_completion_date: {
            type: Sequelize.DATEONLY,
            allowNull: true,
          },
          actual_completion_date: { type: Sequelize.DATEONLY, allowNull: true },
          project_manager_id: foreignKey(Sequelize, 'users', {
            allowNull: true,
            onDelete: 'SET NULL',
          }),
          // Administrative information; never exposed by public endpoints.
          internal_notes: { type: Sequelize.TEXT, allowNull: true },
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
      await addIndex(queryInterface, 'projects', ['slug'], transaction, {
        unique: true,
      });
      await addCheck(
        queryInterface,
        'projects',
        'projects_slug_format_check',
        SLUG_CHECK(),
        transaction,
      );
      await addEnumCheck(
        queryInterface,
        'projects',
        'project_type',
        PROJECT_TYPES,
        transaction,
      );
      await addEnumCheck(
        queryInterface,
        'projects',
        'status',
        PROJECT_STATUSES,
        transaction,
      );
      await addEnumCheck(
        queryInterface,
        'projects',
        'publication_status',
        PUBLICATION_STATUSES,
        transaction,
      );
      await addCheck(
        queryInterface,
        'projects',
        'projects_published_at_check',
        "publication_status <> 'PUBLISHED' OR published_at IS NOT NULL",
        transaction,
      );
      await addCheck(
        queryInterface,
        'projects',
        'projects_dates_check',
        'expected_completion_date IS NULL OR planned_start_date IS NULL OR expected_completion_date >= planned_start_date',
        transaction,
      );
      await addCheck(
        queryInterface,
        'projects',
        'projects_completion_check',
        "(status <> 'COMPLETED' OR actual_completion_date IS NOT NULL) AND (actual_completion_date IS NULL OR status IN ('COMPLETED', 'MAINTENANCE'))",
        transaction,
      );
      await addIndex(queryInterface, 'projects', ['temple_id'], transaction);
      await addIndex(queryInterface, 'projects', ['status'], transaction);
      await addIndex(
        queryInterface,
        'projects',
        ['publication_status', 'created_at'],
        transaction,
      );

      await queryInterface.createTable(
        'land_parcels',
        {
          id: uuidPrimaryKey(Sequelize),
          project_id: foreignKey(Sequelize, 'projects', {
            onDelete: 'CASCADE',
          }),
          survey_number: { type: Sequelize.STRING(100), allowNull: false },
          land_area: { type: Sequelize.DECIMAL(14, 4), allowNull: false },
          land_unit: { type: Sequelize.STRING(20), allowNull: false },
          address: { type: Sequelize.STRING(500), allowNull: false },
          city: { type: Sequelize.STRING(100), allowNull: true },
          district: { type: Sequelize.STRING(100), allowNull: true },
          state: { type: Sequelize.STRING(100), allowNull: true },
          postal_code: { type: Sequelize.STRING(20), allowNull: true },
          ownership_status: {
            type: Sequelize.STRING(20),
            allowNull: false,
            defaultValue: 'IDENTIFIED',
          },
          legal_verification_status: {
            type: Sequelize.STRING(20),
            allowNull: false,
            defaultValue: 'NOT_STARTED',
          },
          // Registry / sale-deed / survey record references.
          document_references: { type: Sequelize.TEXT, allowNull: true },
          notes: { type: Sequelize.TEXT, allowNull: true },
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addEnumCheck(
        queryInterface,
        'land_parcels',
        'land_unit',
        LAND_UNITS,
        transaction,
      );
      await addEnumCheck(
        queryInterface,
        'land_parcels',
        'ownership_status',
        OWNERSHIP_STATUSES,
        transaction,
      );
      await addEnumCheck(
        queryInterface,
        'land_parcels',
        'legal_verification_status',
        LEGAL_STATUSES,
        transaction,
      );
      await addCheck(
        queryInterface,
        'land_parcels',
        'land_parcels_area_check',
        'land_area > 0',
        transaction,
      );
      await addCheck(
        queryInterface,
        'land_parcels',
        'land_parcels_acquired_verified_check',
        "ownership_status <> 'ACQUIRED' OR legal_verification_status = 'VERIFIED'",
        transaction,
      );
      await addIndex(
        queryInterface,
        'land_parcels',
        ['project_id', 'survey_number'],
        transaction,
        { unique: true },
      );

      await queryInterface.createTable(
        'project_milestones',
        {
          id: uuidPrimaryKey(Sequelize),
          project_id: foreignKey(Sequelize, 'projects', {
            onDelete: 'CASCADE',
          }),
          name: { type: Sequelize.STRING(200), allowNull: false },
          description: { type: Sequelize.TEXT, allowNull: true },
          planned_date: { type: Sequelize.DATEONLY, allowNull: true },
          actual_date: { type: Sequelize.DATEONLY, allowNull: true },
          status: {
            type: Sequelize.STRING(20),
            allowNull: false,
            defaultValue: 'PENDING',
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
      await addEnumCheck(
        queryInterface,
        'project_milestones',
        'status',
        MILESTONE_STATUSES,
        transaction,
      );
      await addCheck(
        queryInterface,
        'project_milestones',
        'project_milestones_completed_check',
        "status <> 'COMPLETED' OR actual_date IS NOT NULL",
        transaction,
      );
      await addIndex(
        queryInterface,
        'project_milestones',
        ['project_id', 'display_order'],
        transaction,
      );

      await queryInterface.createTable(
        'project_updates',
        {
          id: uuidPrimaryKey(Sequelize),
          project_id: foreignKey(Sequelize, 'projects', {
            onDelete: 'CASCADE',
          }),
          title: { type: Sequelize.STRING(200), allowNull: false },
          description: { type: Sequelize.TEXT, allowNull: false },
          update_date: { type: Sequelize.DATEONLY, allowNull: false },
          progress_percentage: { type: Sequelize.SMALLINT, allowNull: true },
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
      await addEnumCheck(
        queryInterface,
        'project_updates',
        'publication_status',
        PUBLICATION_STATUSES,
        transaction,
      );
      await addCheck(
        queryInterface,
        'project_updates',
        'project_updates_progress_check',
        'progress_percentage IS NULL OR progress_percentage BETWEEN 0 AND 100',
        transaction,
      );
      await addCheck(
        queryInterface,
        'project_updates',
        'project_updates_published_at_check',
        "publication_status <> 'PUBLISHED' OR published_at IS NOT NULL",
        transaction,
      );
      await addIndex(
        queryInterface,
        'project_updates',
        ['project_id', 'update_date'],
        transaction,
      );

      await queryInterface.createTable(
        'project_update_media',
        {
          id: uuidPrimaryKey(Sequelize),
          project_update_id: foreignKey(Sequelize, 'project_updates', {
            onDelete: 'CASCADE',
          }),
          media_id: foreignKey(Sequelize, 'media'),
          caption: { type: Sequelize.STRING(300), allowNull: true },
          display_order: {
            type: Sequelize.INTEGER,
            allowNull: false,
            defaultValue: 0,
          },
          ...createdAt(Sequelize),
        },
        { transaction },
      );
      await addIndex(
        queryInterface,
        'project_update_media',
        ['project_update_id', 'media_id'],
        transaction,
        {
          unique: true,
        },
      );
      await addIndex(
        queryInterface,
        'project_update_media',
        ['media_id'],
        transaction,
      );

      await queryInterface.createTable(
        'temple_design_principles',
        {
          id: uuidPrimaryKey(Sequelize),
          code: { type: Sequelize.STRING(60), allowNull: false },
          title: { type: Sequelize.STRING(200), allowNull: false },
          description: { type: Sequelize.TEXT, allowNull: false },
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
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addIndex(
        queryInterface,
        'temple_design_principles',
        ['code'],
        transaction,
        { unique: true },
      );
      await addCheck(
        queryInterface,
        'temple_design_principles',
        'temple_design_principles_code_format_check',
        "code ~ '^[A-Z][A-Z0-9_]*$'",
        transaction,
      );
      await addEnumCheck(
        queryInterface,
        'temple_design_principles',
        'status',
        PRINCIPLE_STATUSES,
        transaction,
      );

      await queryInterface.createTable(
        'project_design_principles',
        {
          id: uuidPrimaryKey(Sequelize),
          project_id: foreignKey(Sequelize, 'projects', {
            onDelete: 'CASCADE',
          }),
          design_principle_id: foreignKey(
            Sequelize,
            'temple_design_principles',
          ),
          // How this project applies the principle.
          notes: { type: Sequelize.TEXT, allowNull: true },
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addIndex(
        queryInterface,
        'project_design_principles',
        ['project_id', 'design_principle_id'],
        transaction,
        {
          unique: true,
        },
      );
      await addIndex(
        queryInterface,
        'project_design_principles',
        ['design_principle_id'],
        transaction,
      );
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.dropTable('project_design_principles', {
        transaction,
      });
      await queryInterface.dropTable('temple_design_principles', {
        transaction,
      });
      await queryInterface.dropTable('project_update_media', { transaction });
      await queryInterface.dropTable('project_updates', { transaction });
      await queryInterface.dropTable('project_milestones', { transaction });
      await queryInterface.dropTable('land_parcels', { transaction });
      await queryInterface.dropTable('projects', { transaction });
    });
  },
};
