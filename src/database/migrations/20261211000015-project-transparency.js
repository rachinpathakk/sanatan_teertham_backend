'use strict';

const {
  uuidPrimaryKey,
  timestamps,
  foreignKey,
  addCheck,
  addEnumCheck,
  addIndex,
  CURRENCY_CHECK,
} = require('../utils/migration.helpers');

const PROJECT_TYPES_BEFORE = [
  'NEW_TEMPLE',
  'TEMPLE_RENOVATION',
  'FACILITY_DEVELOPMENT',
  'LAND_ACQUISITION',
  'MAINTENANCE',
  'OTHER',
];
const PROJECT_TYPES = [
  ...PROJECT_TYPES_BEFORE,
  'LEGAL_DOCUMENTATION',
  'TEMPLE_EXPANSION',
  'INFRASTRUCTURE',
];
const PROJECT_STATUSES_BEFORE = [
  'PLANNING',
  'LAND_IDENTIFICATION',
  'LEGAL_DUE_DILIGENCE',
  'LAND_ACQUIRED',
  'PERMISSIONS',
  'CONSTRUCTION',
  'COMPLETED',
  'MAINTENANCE',
];
const PROJECT_STATUSES = [...PROJECT_STATUSES_BEFORE, 'ON_HOLD', 'CANCELLED'];
const MILESTONE_STATUSES_BEFORE = [
  'PENDING',
  'IN_PROGRESS',
  'COMPLETED',
  'DELAYED',
  'CANCELLED',
];
const MILESTONE_STATUSES = [...MILESTONE_STATUSES_BEFORE, 'ON_HOLD'];
const UPDATE_CATEGORIES = [
  'LAND_UPDATE',
  'DOCUMENTATION_UPDATE',
  'CONSTRUCTION_UPDATE',
  'RENOVATION_UPDATE',
  'FINANCIAL_UPDATE',
  'FACILITY_UPDATE',
  'GENERAL_UPDATE',
];
const COMPONENT_CATEGORIES = [
  'TEMPLE_STRUCTURE',
  'FACILITY',
  'SPIRITUAL_ACTIVITY',
  'COMMUNITY_ACTIVITY',
  'EDUCATIONAL_ACTIVITY',
  'CULTURAL_ACTIVITY',
  'INFRASTRUCTURE',
  'OTHER',
];
const COMPONENT_STATUSES = [
  'PLANNED',
  'IN_PROGRESS',
  'COMPLETED',
  'ON_HOLD',
  'CANCELLED',
];
const PROJECT_MEDIA_TYPES = [
  'GALLERY',
  'BEFORE',
  'AFTER',
  'PROGRESS',
  'DOCUMENT',
];

const COORDINATES_CHECK =
  '(latitude IS NULL) = (longitude IS NULL) AND (latitude IS NULL OR (latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180))';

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

async function addColumns(queryInterface, table, columns, transaction) {
  for (const [name, definition] of Object.entries(columns)) {
    await queryInterface.addColumn(table, name, definition, { transaction });
  }
}

/**
 * Temple development projects and public transparency.
 *
 * Projects gain the public story (vision, mission, purpose, objectives), their
 * own location, a cover image, a display order and a budget (estimated and
 * approved, shown publicly only when budget_public). New project types and the
 * ON_HOLD / CANCELLED statuses are added.
 *
 * New tables:
 *   - project_components: the planned scope (structures, facilities, activities).
 *   - project_media: project photos, videos and public documents, optionally
 *     about one milestone or one land parcel; before/after and progress photos.
 * Land parcels gain coordinates, the acquisition date and an explicit public
 * flag with a public description (everything else stays internal). Milestones
 * gain a completion percentage, a public flag, ON_HOLD and authorship. Updates
 * gain a category and an optional milestone. Expenses gain is_public: an
 * approved expense of a published project is itemised publicly only when set
 * (totals always count every approved expense).
 *
 * Temples no longer have a draft step: existing DRAFT temples become
 * PUBLISHED (published_at kept or set now). ARCHIVED temples stay archived
 * (hidden) until restored. The unused temples.publish permission is removed;
 * the seeder adds temples.change_status and the other new permissions.
 */
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      // --- projects -------------------------------------------------------------
      await replaceEnumCheck(
        queryInterface,
        'projects',
        'project_type',
        PROJECT_TYPES,
        transaction,
      );
      await replaceEnumCheck(
        queryInterface,
        'projects',
        'status',
        PROJECT_STATUSES,
        transaction,
      );
      await addColumns(
        queryInterface,
        'projects',
        {
          short_description: { type: Sequelize.STRING(500), allowNull: true },
          vision: { type: Sequelize.TEXT, allowNull: true },
          mission: { type: Sequelize.TEXT, allowNull: true },
          purpose: { type: Sequelize.TEXT, allowNull: true },
          objectives: { type: Sequelize.TEXT, allowNull: true },
          address_line: { type: Sequelize.STRING(500), allowNull: true },
          city: { type: Sequelize.STRING(100), allowNull: true },
          district: { type: Sequelize.STRING(100), allowNull: true },
          state: { type: Sequelize.STRING(100), allowNull: true },
          country: { type: Sequelize.STRING(100), allowNull: true },
          postal_code: { type: Sequelize.STRING(20), allowNull: true },
          latitude: { type: Sequelize.DECIMAL(9, 6), allowNull: true },
          longitude: { type: Sequelize.DECIMAL(9, 6), allowNull: true },
          cover_image_media_id: foreignKey(Sequelize, 'media', {
            allowNull: true,
          }),
          display_order: {
            type: Sequelize.INTEGER,
            allowNull: false,
            defaultValue: 0,
          },
          estimated_budget: { type: Sequelize.DECIMAL(14, 2), allowNull: true },
          approved_budget: { type: Sequelize.DECIMAL(14, 2), allowNull: true },
          budget_currency: { type: Sequelize.STRING(3), allowNull: true },
          budget_approved_on: { type: Sequelize.DATEONLY, allowNull: true },
          budget_notes: { type: Sequelize.TEXT, allowNull: true },
          budget_public: {
            type: Sequelize.BOOLEAN,
            allowNull: false,
            defaultValue: false,
          },
        },
        transaction,
      );
      await addCheck(
        queryInterface,
        'projects',
        'projects_coordinates_check',
        COORDINATES_CHECK,
        transaction,
      );
      await addCheck(
        queryInterface,
        'projects',
        'projects_display_order_check',
        'display_order >= 0',
        transaction,
      );
      await addCheck(
        queryInterface,
        'projects',
        'projects_budget_check',
        `(estimated_budget IS NULL OR estimated_budget > 0)
         AND (approved_budget IS NULL OR approved_budget > 0)
         AND (budget_approved_on IS NULL OR approved_budget IS NOT NULL)
         AND ((estimated_budget IS NULL AND approved_budget IS NULL) = (budget_currency IS NULL))
         AND (budget_currency IS NULL OR ${CURRENCY_CHECK('budget_currency')})`,
        transaction,
      );
      await addIndex(
        queryInterface,
        'projects',
        ['cover_image_media_id'],
        transaction,
      );
      await addIndex(
        queryInterface,
        'projects',
        ['state', 'district', 'city'],
        transaction,
      );

      // --- land parcels -----------------------------------------------------------
      await addColumns(
        queryInterface,
        'land_parcels',
        {
          country: { type: Sequelize.STRING(100), allowNull: true },
          latitude: { type: Sequelize.DECIMAL(9, 6), allowNull: true },
          longitude: { type: Sequelize.DECIMAL(9, 6), allowNull: true },
          acquired_on: { type: Sequelize.DATEONLY, allowNull: true },
          is_public: {
            type: Sequelize.BOOLEAN,
            allowNull: false,
            defaultValue: false,
          },
          public_description: { type: Sequelize.TEXT, allowNull: true },
        },
        transaction,
      );
      await addCheck(
        queryInterface,
        'land_parcels',
        'land_parcels_coordinates_check',
        COORDINATES_CHECK,
        transaction,
      );
      await addCheck(
        queryInterface,
        'land_parcels',
        'land_parcels_acquired_on_check',
        "acquired_on IS NULL OR ownership_status = 'ACQUIRED'",
        transaction,
      );

      // --- milestones -------------------------------------------------------------
      await replaceEnumCheck(
        queryInterface,
        'project_milestones',
        'status',
        MILESTONE_STATUSES,
        transaction,
      );
      await addColumns(
        queryInterface,
        'project_milestones',
        {
          completion_percentage: { type: Sequelize.SMALLINT, allowNull: true },
          is_public: {
            type: Sequelize.BOOLEAN,
            allowNull: false,
            defaultValue: true,
          },
          created_by: foreignKey(Sequelize, 'users', {
            allowNull: true,
            onDelete: 'SET NULL',
          }),
          updated_by: foreignKey(Sequelize, 'users', {
            allowNull: true,
            onDelete: 'SET NULL',
          }),
        },
        transaction,
      );
      await addCheck(
        queryInterface,
        'project_milestones',
        'project_milestones_completion_percentage_check',
        'completion_percentage IS NULL OR completion_percentage BETWEEN 0 AND 100',
        transaction,
      );

      // --- progress updates -------------------------------------------------------
      await addColumns(
        queryInterface,
        'project_updates',
        {
          category: {
            type: Sequelize.STRING(30),
            allowNull: false,
            defaultValue: 'GENERAL_UPDATE',
          },
          milestone_id: foreignKey(Sequelize, 'project_milestones', {
            allowNull: true,
            onDelete: 'SET NULL',
          }),
        },
        transaction,
      );
      await addEnumCheck(
        queryInterface,
        'project_updates',
        'category',
        UPDATE_CATEGORIES,
        transaction,
      );
      await addIndex(
        queryInterface,
        'project_updates',
        ['milestone_id'],
        transaction,
      );

      // --- development scope --------------------------------------------------------
      await queryInterface.createTable(
        'project_components',
        {
          id: uuidPrimaryKey(Sequelize),
          project_id: foreignKey(Sequelize, 'projects', {
            onDelete: 'CASCADE',
          }),
          name: { type: Sequelize.STRING(200), allowNull: false },
          description: { type: Sequelize.TEXT, allowNull: true },
          category: { type: Sequelize.STRING(30), allowNull: false },
          status: {
            type: Sequelize.STRING(20),
            allowNull: false,
            defaultValue: 'PLANNED',
          },
          display_order: {
            type: Sequelize.INTEGER,
            allowNull: false,
            defaultValue: 0,
          },
          is_public: {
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
        'project_components',
        'category',
        COMPONENT_CATEGORIES,
        transaction,
      );
      await addEnumCheck(
        queryInterface,
        'project_components',
        'status',
        COMPONENT_STATUSES,
        transaction,
      );
      await addCheck(
        queryInterface,
        'project_components',
        'project_components_display_order_check',
        'display_order >= 0',
        transaction,
      );
      await addIndex(
        queryInterface,
        'project_components',
        ['project_id', 'display_order'],
        transaction,
      );

      // --- project media ------------------------------------------------------------
      await queryInterface.createTable(
        'project_media',
        {
          id: uuidPrimaryKey(Sequelize),
          project_id: foreignKey(Sequelize, 'projects', {
            onDelete: 'CASCADE',
          }),
          milestone_id: foreignKey(Sequelize, 'project_milestones', {
            allowNull: true,
            onDelete: 'CASCADE',
          }),
          land_parcel_id: foreignKey(Sequelize, 'land_parcels', {
            allowNull: true,
            onDelete: 'CASCADE',
          }),
          media_id: foreignKey(Sequelize, 'media'),
          media_type: {
            type: Sequelize.STRING(15),
            allowNull: false,
            defaultValue: 'GALLERY',
          },
          caption: { type: Sequelize.STRING(300), allowNull: true },
          display_order: {
            type: Sequelize.INTEGER,
            allowNull: false,
            defaultValue: 0,
          },
          is_public: {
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
        'project_media',
        'media_type',
        PROJECT_MEDIA_TYPES,
        transaction,
      );
      await addCheck(
        queryInterface,
        'project_media',
        'project_media_single_target_check',
        'milestone_id IS NULL OR land_parcel_id IS NULL',
        transaction,
      );
      await addCheck(
        queryInterface,
        'project_media',
        'project_media_display_order_check',
        'display_order >= 0',
        transaction,
      );
      await queryInterface.sequelize.query(
        `CREATE UNIQUE INDEX "project_media_target_media_unique" ON "project_media" (
           project_id,
           COALESCE(milestone_id, '00000000-0000-0000-0000-000000000000'::uuid),
           COALESCE(land_parcel_id, '00000000-0000-0000-0000-000000000000'::uuid),
           media_id)`,
        { transaction },
      );
      await addIndex(
        queryInterface,
        'project_media',
        ['project_id', 'display_order'],
        transaction,
      );
      await addIndex(
        queryInterface,
        'project_media',
        ['milestone_id'],
        transaction,
      );
      await addIndex(
        queryInterface,
        'project_media',
        ['land_parcel_id'],
        transaction,
      );
      await addIndex(
        queryInterface,
        'project_media',
        ['media_id'],
        transaction,
      );

      // --- expenses -------------------------------------------------------------------
      await queryInterface.addColumn(
        'expenses',
        'is_public',
        { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
        { transaction },
      );
      await addCheck(
        queryInterface,
        'expenses',
        'expenses_is_public_check',
        "NOT is_public OR status = 'APPROVED'",
        transaction,
      );

      // --- temples: no draft step -----------------------------------------------------
      await queryInterface.sequelize.query(
        `UPDATE temples SET publication_status = 'PUBLISHED', published_at = COALESCE(published_at, now()), updated_at = now()
         WHERE publication_status = 'DRAFT'`,
        { transaction },
      );
      await queryInterface.sequelize.query(
        `DELETE FROM permissions WHERE code = 'temples.publish'`,
        { transaction },
      );
    });
  },

  /**
   * Drops the new tables and columns (their data goes with them, as with any
   * dropped table). Rows using the new enum values are moved to the closest
   * previous value first: ON_HOLD/CANCELLED projects back to PLANNING, ON_HOLD
   * milestones to DELAYED, the new project types to OTHER. Temples published
   * by the up migration stay published. temples.publish is re-created by
   * re-running the previous RBAC seed data if needed.
   */
  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const run = (sql) => queryInterface.sequelize.query(sql, { transaction });
      await run(
        'ALTER TABLE expenses DROP CONSTRAINT expenses_is_public_check',
      );
      await queryInterface.removeColumn('expenses', 'is_public', {
        transaction,
      });
      await queryInterface.dropTable('project_media', { transaction });
      await queryInterface.dropTable('project_components', { transaction });

      await queryInterface.removeColumn('project_updates', 'milestone_id', {
        transaction,
      });
      await run(
        'ALTER TABLE project_updates DROP CONSTRAINT project_updates_category_check',
      );
      await queryInterface.removeColumn('project_updates', 'category', {
        transaction,
      });

      await run(
        "UPDATE project_milestones SET status = 'DELAYED' WHERE status = 'ON_HOLD'",
      );
      await replaceEnumCheck(
        queryInterface,
        'project_milestones',
        'status',
        MILESTONE_STATUSES_BEFORE,
        transaction,
      );
      await run(
        'ALTER TABLE project_milestones DROP CONSTRAINT project_milestones_completion_percentage_check',
      );
      for (const column of [
        'completion_percentage',
        'is_public',
        'created_by',
        'updated_by',
      ]) {
        await queryInterface.removeColumn('project_milestones', column, {
          transaction,
        });
      }

      await run(
        'ALTER TABLE land_parcels DROP CONSTRAINT land_parcels_coordinates_check',
      );
      await run(
        'ALTER TABLE land_parcels DROP CONSTRAINT land_parcels_acquired_on_check',
      );
      for (const column of [
        'country',
        'latitude',
        'longitude',
        'acquired_on',
        'is_public',
        'public_description',
      ]) {
        await queryInterface.removeColumn('land_parcels', column, {
          transaction,
        });
      }

      await run(
        "UPDATE projects SET status = 'PLANNING' WHERE status IN ('ON_HOLD', 'CANCELLED')",
      );
      await run(
        "UPDATE projects SET project_type = 'OTHER' WHERE project_type IN ('LEGAL_DOCUMENTATION', 'TEMPLE_EXPANSION', 'INFRASTRUCTURE')",
      );
      await replaceEnumCheck(
        queryInterface,
        'projects',
        'status',
        PROJECT_STATUSES_BEFORE,
        transaction,
      );
      await replaceEnumCheck(
        queryInterface,
        'projects',
        'project_type',
        PROJECT_TYPES_BEFORE,
        transaction,
      );
      for (const name of [
        'projects_coordinates_check',
        'projects_display_order_check',
        'projects_budget_check',
      ]) {
        await run(`ALTER TABLE projects DROP CONSTRAINT ${name}`);
      }
      for (const column of [
        'short_description',
        'vision',
        'mission',
        'purpose',
        'objectives',
        'address_line',
        'city',
        'district',
        'state',
        'country',
        'postal_code',
        'latitude',
        'longitude',
        'cover_image_media_id',
        'display_order',
        'estimated_budget',
        'approved_budget',
        'budget_currency',
        'budget_approved_on',
        'budget_notes',
        'budget_public',
      ]) {
        await queryInterface.removeColumn('projects', column, { transaction });
      }
    });
  },
};
