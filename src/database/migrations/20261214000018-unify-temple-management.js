'use strict';

const {
  addCheck,
  addEnumCheck,
  addIndex,
} = require('../utils/migration.helpers');

/*
 * ONE TEMPLE RECORD FOR THE WHOLE TEMPLE LIFECYCLE
 *
 * Until now a temple and its "projects" were two separate records, each with
 * its own name, location, status and publication. From here on the temple is
 * the single record: its land, development plan, budget, milestones, progress
 * updates, scope, design principles and photos all belong to the temple.
 *
 * Schema
 *   temples: two independent statuses replace the old `status` column
 *     - development_status: PLANNED ... UNDER_CONSTRUCTION, UNDER_RENOVATION,
 *       COMPLETED, ON_HOLD, CANCELLED (how far the building work is);
 *     - operational_status: NOT_OPEN, OPEN, TEMPORARILY_CLOSED,
 *       PERMANENTLY_CLOSED (whether visitors can come), with the closure
 *       reason, the date it closed and the expected reopening date;
 *     plus the development plan (short description, vision, mission, purpose,
 *     objectives, planned development), planned/expected/actual dates, the
 *     budget (moved from projects), a development manager, internal notes and
 *     a display order. The address is optional: a temple may be recorded
 *     before its land is found. The old `status` column is kept, renamed
 *     legacy_status, untouched (for the down migration and for reference).
 *   project_milestones, project_updates, project_update_media,
 *   project_components and project_design_principles are renamed temple_*
 *   (temple_design_principle_links for the last). They, and land_parcels,
 *   gain temple_id; their project_id becomes legacy_project_id (nullable),
 *   kept so every row can be traced to the project it was recorded under.
 *   temple_media gains media_type (GALLERY, BEFORE, AFTER, PROGRESS, LAND,
 *   DOCUMENT), an optional milestone or land parcel, is_public and
 *   legacy_project_media_id: project photos and documents are copied into it.
 *   expenses.project_id becomes legacy_project_id; expenses are tagged with
 *   their temple only.
 *   projects is kept, read-only, as history: merged_into_temple_at and
 *   merge_note record what happened to each project.
 *
 * Data (nothing is deleted)
 *   - A project linked to a temple is merged into that temple.
 *   - A NEW_TEMPLE project without a temple describes a temple that did not
 *     have a record yet: a temple is created from it (same name, unique slug,
 *     its location, cover image, publication status and dates) and the
 *     project is merged into it.
 *   - Any other project without a temple is NOT guessed: it stays unmerged
 *     (merge_note says so) with its land, milestones, updates and media, until
 *     an administrator attaches it to the right temple
 *     (POST /admin/legacy-projects/:id/attach).
 *   - Merging moves the children (temple_id set), copies the project's media
 *     into temple_media, tags the project's expenses with the temple and fills
 *     the temple's empty development fields from the project only when the
 *     temple has exactly one project carrying that value (several projects
 *     with different budgets are not added up or chosen between: they stay on
 *     the project records, visible in the temple's history).
 *   - Status mapping (temples that existed before):
 *       PLANNED            -> PLANNED / NOT_OPEN
 *       UNDER_CONSTRUCTION -> UNDER_CONSTRUCTION / NOT_OPEN
 *       ACTIVE             -> COMPLETED / OPEN
 *       UNDER_RENOVATION   -> UNDER_RENOVATION / TEMPORARILY_CLOSED
 *       CLOSED             -> COMPLETED / TEMPORARILY_CLOSED
 *     (the old single status could not say whether a temple under renovation
 *     or "closed" still received visitors; the cautious choice is shown and
 *     should be confirmed by an administrator). A temple not built yet (old
 *     PLANNED or UNDER_CONSTRUCTION) with exactly one active project takes the
 *     project's finer stage instead.
 *   - Project status -> development status:
 *       PLANNING -> PLANNED, LAND_IDENTIFICATION -> LAND_IDENTIFICATION,
 *       LEGAL_DUE_DILIGENCE -> DOCUMENTATION, LAND_ACQUIRED -> LAND_ACQUISITION,
 *       PERMISSIONS -> DESIGN_AND_APPROVAL, CONSTRUCTION -> UNDER_CONSTRUCTION
 *       (UNDER_RENOVATION for renovation projects), COMPLETED and
 *       MAINTENANCE -> COMPLETED, ON_HOLD -> ON_HOLD, CANCELLED -> CANCELLED.
 *     A temple created from a project starts NOT_OPEN: a completed project
 *     does not prove the temple receives visitors.
 *   - One audit entry per merged project (temple.legacy_project_merged).
 *
 * Permissions (grants kept): projects.read -> temple_development.read,
 * projects.manage -> temple_development.manage, project_budgets.manage ->
 * temple_budgets.manage, project_progress.manage -> temple_progress.manage.
 * projects.publish is removed: a temple has no separate project to publish,
 * and progress updates are published with temple_progress.manage.
 */

const DEVELOPMENT_STATUSES = [
  'PLANNED',
  'LAND_IDENTIFICATION',
  'LAND_ACQUISITION',
  'DOCUMENTATION',
  'DESIGN_AND_APPROVAL',
  'UNDER_CONSTRUCTION',
  'UNDER_RENOVATION',
  'COMPLETED',
  'ON_HOLD',
  'CANCELLED',
];
const OPERATIONAL_STATUSES = [
  'NOT_OPEN',
  'OPEN',
  'TEMPORARILY_CLOSED',
  'PERMANENTLY_CLOSED',
];
const TEMPLE_MEDIA_TYPES = [
  'GALLERY',
  'BEFORE',
  'AFTER',
  'PROGRESS',
  'LAND',
  'DOCUMENT',
];
const NIL_UUID = "'00000000-0000-0000-0000-000000000000'::uuid";

/** Child tables: [old name, new name]. land_parcels keeps its name. */
const RENAMED = [
  ['project_milestones', 'temple_milestones'],
  ['project_updates', 'temple_updates'],
  ['project_components', 'temple_components'],
  ['project_design_principles', 'temple_design_principle_links'],
];
const CHILD_TABLES = [
  'land_parcels',
  'temple_milestones',
  'temple_updates',
  'temple_components',
  'temple_design_principle_links',
];

const PERMISSION_RENAMES = [
  [
    'projects.read',
    'temple_development.read',
    "View every temple's development records: land, plan, milestones, updates, scope and budget",
  ],
  [
    'projects.manage',
    'temple_development.manage',
    "Edit a temple's land parcels, development plan, scope and design principles",
  ],
  [
    'project_budgets.manage',
    'temple_budgets.manage',
    "Set a temple's estimated and approved budget and whether it is shown publicly",
  ],
  [
    'project_progress.manage',
    'temple_progress.manage',
    "Change a temple's development stage; write its milestones, progress updates and development photos",
  ],
];

const PROJECT_STAGE_SQL = `CASE p.status
    WHEN 'PLANNING' THEN 'PLANNED'
    WHEN 'LAND_IDENTIFICATION' THEN 'LAND_IDENTIFICATION'
    WHEN 'LEGAL_DUE_DILIGENCE' THEN 'DOCUMENTATION'
    WHEN 'LAND_ACQUIRED' THEN 'LAND_ACQUISITION'
    WHEN 'PERMISSIONS' THEN 'DESIGN_AND_APPROVAL'
    WHEN 'CONSTRUCTION' THEN CASE WHEN p.project_type = 'TEMPLE_RENOVATION'
                                  THEN 'UNDER_RENOVATION' ELSE 'UNDER_CONSTRUCTION' END
    WHEN 'COMPLETED' THEN 'COMPLETED'
    WHEN 'MAINTENANCE' THEN 'COMPLETED'
    WHEN 'ON_HOLD' THEN 'ON_HOLD'
    WHEN 'CANCELLED' THEN 'CANCELLED'
  END`;

/** Text columns copied from a project into its temple when the temple has none. */
const PLAN_FIELDS = [
  ['short_description', 'short_description'],
  ['vision', 'vision'],
  ['mission', 'mission'],
  ['purpose', 'purpose'],
  ['objectives', 'objectives'],
  ['development_plan', 'description'],
  ['planned_start_date', 'planned_start_date'],
  ['expected_completion_date', 'expected_completion_date'],
  ['actual_completion_date', 'actual_completion_date'],
  ['development_manager_id', 'project_manager_id'],
  ['internal_notes', 'internal_notes'],
];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const run = (sql, transaction, replacements) =>
      queryInterface.sequelize.query(sql, { transaction, replacements });

    await queryInterface.sequelize.transaction(async (transaction) => {
      // --- temples ---------------------------------------------------------------
      await queryInterface.renameColumn('temples', 'status', 'legacy_status', {
        transaction,
      });
      await run(
        `ALTER TABLE temples ALTER COLUMN legacy_status DROP NOT NULL,
                             ALTER COLUMN legacy_status DROP DEFAULT,
                             ALTER COLUMN address_line1 DROP NOT NULL,
                             ALTER COLUMN city DROP NOT NULL,
                             ALTER COLUMN state DROP NOT NULL,
                             ALTER COLUMN country DROP NOT NULL`,
        transaction,
      );
      const add = (column, definition) =>
        queryInterface.addColumn('temples', column, definition, {
          transaction,
        });
      await add('development_status', {
        type: Sequelize.STRING(30),
        allowNull: false,
        defaultValue: 'PLANNED',
      });
      await add('operational_status', {
        type: Sequelize.STRING(30),
        allowNull: false,
        defaultValue: 'NOT_OPEN',
      });
      await add('closure_reason', { type: Sequelize.TEXT, allowNull: true });
      await add('closed_since', { type: Sequelize.DATEONLY, allowNull: true });
      await add('expected_reopening_date', {
        type: Sequelize.DATEONLY,
        allowNull: true,
      });
      await add('short_description', {
        type: Sequelize.STRING(500),
        allowNull: true,
      });
      for (const column of [
        'vision',
        'mission',
        'purpose',
        'objectives',
        'development_plan',
      ]) {
        await add(column, { type: Sequelize.TEXT, allowNull: true });
      }
      for (const column of [
        'planned_start_date',
        'expected_completion_date',
        'actual_completion_date',
        'budget_approved_on',
      ]) {
        await add(column, { type: Sequelize.DATEONLY, allowNull: true });
      }
      await add('estimated_budget', {
        type: Sequelize.DECIMAL(14, 2),
        allowNull: true,
      });
      await add('approved_budget', {
        type: Sequelize.DECIMAL(14, 2),
        allowNull: true,
      });
      await add('budget_currency', {
        type: Sequelize.STRING(3),
        allowNull: true,
      });
      await add('budget_notes', { type: Sequelize.TEXT, allowNull: true });
      await add('budget_public', {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      });
      await add('development_manager_id', {
        type: Sequelize.UUID,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      });
      await add('internal_notes', { type: Sequelize.TEXT, allowNull: true });
      await add('display_order', {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      });
      // The project a temple was created from by this migration (traceability).
      await add('created_from_project_id', {
        type: Sequelize.UUID,
        allowNull: true,
        references: { model: 'projects', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      });

      await run(
        `UPDATE temples SET
           development_status = CASE legacy_status
             WHEN 'PLANNED' THEN 'PLANNED'
             WHEN 'UNDER_CONSTRUCTION' THEN 'UNDER_CONSTRUCTION'
             WHEN 'ACTIVE' THEN 'COMPLETED'
             WHEN 'UNDER_RENOVATION' THEN 'UNDER_RENOVATION'
             WHEN 'CLOSED' THEN 'COMPLETED'
             ELSE 'PLANNED' END,
           operational_status = CASE legacy_status
             WHEN 'ACTIVE' THEN 'OPEN'
             WHEN 'UNDER_RENOVATION' THEN 'TEMPORARILY_CLOSED'
             WHEN 'CLOSED' THEN 'TEMPORARILY_CLOSED'
             ELSE 'NOT_OPEN' END`,
        transaction,
      );

      // --- projects become history ---------------------------------------------------
      await queryInterface.addColumn(
        'projects',
        'merged_into_temple_at',
        { type: Sequelize.DATE, allowNull: true },
        { transaction },
      );
      await queryInterface.addColumn(
        'projects',
        'merge_note',
        { type: Sequelize.TEXT, allowNull: true },
        { transaction },
      );

      // --- child tables: rename and key them by temple ----------------------------------
      for (const [from, to] of RENAMED) {
        await queryInterface.renameTable(from, to, { transaction });
      }
      await queryInterface.renameTable(
        'project_update_media',
        'temple_update_media',
        { transaction },
      );
      await queryInterface.renameColumn(
        'temple_update_media',
        'project_update_id',
        'temple_update_id',
        { transaction },
      );
      for (const table of CHILD_TABLES) {
        await queryInterface.renameColumn(
          table,
          'project_id',
          'legacy_project_id',
          { transaction },
        );
        await run(
          `ALTER TABLE "${table}" ALTER COLUMN legacy_project_id DROP NOT NULL`,
          transaction,
        );
        // RESTRICT: a temple with development records is not deleted by accident.
        await queryInterface.addColumn(
          table,
          'temple_id',
          {
            type: Sequelize.UUID,
            allowNull: true,
            references: { model: 'temples', key: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'RESTRICT',
          },
          { transaction },
        );
        // Deleting a legacy project must not take the temple's records with it.
        await relinkProjectForeignKey(run, table, 'SET NULL', transaction);
        await addCheck(
          queryInterface,
          table,
          `${table}_owner_check`,
          'temple_id IS NOT NULL OR legacy_project_id IS NOT NULL',
          transaction,
        );
      }
      // Survey numbers are unique per temple (checked by the service: a
      // temple may merge several projects that each recorded the same
      // parcel, which an administrator then reconciles).
      await run(
        'DROP INDEX IF EXISTS "land_parcels_project_id_survey_number_unique"',
        transaction,
      );
      await addIndex(
        queryInterface,
        'land_parcels',
        ['temple_id', 'survey_number'],
        transaction,
      );
      await addIndex(
        queryInterface,
        'land_parcels',
        ['legacy_project_id'],
        transaction,
      );
      await addIndex(
        queryInterface,
        'temple_milestones',
        ['temple_id', 'display_order'],
        transaction,
      );
      await addIndex(
        queryInterface,
        'temple_updates',
        ['temple_id', 'update_date'],
        transaction,
      );
      await addIndex(
        queryInterface,
        'temple_components',
        ['temple_id', 'display_order'],
        transaction,
      );

      // --- temple_media: development photos and documents -------------------------------
      await queryInterface.addColumn(
        'temple_media',
        'media_type',
        {
          type: Sequelize.STRING(15),
          allowNull: false,
          defaultValue: 'GALLERY',
        },
        { transaction },
      );
      await queryInterface.addColumn(
        'temple_media',
        'milestone_id',
        {
          type: Sequelize.UUID,
          allowNull: true,
          references: { model: 'temple_milestones', key: 'id' },
          onUpdate: 'CASCADE',
          onDelete: 'CASCADE',
        },
        { transaction },
      );
      await queryInterface.addColumn(
        'temple_media',
        'land_parcel_id',
        {
          type: Sequelize.UUID,
          allowNull: true,
          references: { model: 'land_parcels', key: 'id' },
          onUpdate: 'CASCADE',
          onDelete: 'CASCADE',
        },
        { transaction },
      );
      await queryInterface.addColumn(
        'temple_media',
        'is_public',
        { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
        { transaction },
      );
      await queryInterface.addColumn(
        'temple_media',
        'legacy_project_media_id',
        { type: Sequelize.UUID, allowNull: true },
        { transaction },
      );
      await addEnumCheck(
        queryInterface,
        'temple_media',
        'media_type',
        TEMPLE_MEDIA_TYPES,
        transaction,
      );
      await run(
        'ALTER TABLE temple_media DROP CONSTRAINT "temple_media_single_target_check"',
        transaction,
      );
      await addCheck(
        queryInterface,
        'temple_media',
        'temple_media_single_target_check',
        `num_nonnulls(temple_facility_id, temple_policy_id, milestone_id, land_parcel_id) <= 1`,
        transaction,
      );
      await run('DROP INDEX "temple_media_target_media_unique"', transaction);
      await run(
        `CREATE UNIQUE INDEX "temple_media_target_media_unique" ON "temple_media" (
           temple_id,
           COALESCE(temple_facility_id, ${NIL_UUID}),
           COALESCE(temple_policy_id, ${NIL_UUID}),
           COALESCE(milestone_id, ${NIL_UUID}),
           COALESCE(land_parcel_id, ${NIL_UUID}),
           media_type,
           media_id)`,
        transaction,
      );
      await addIndex(
        queryInterface,
        'temple_media',
        ['milestone_id'],
        transaction,
      );
      await addIndex(
        queryInterface,
        'temple_media',
        ['land_parcel_id'],
        transaction,
      );

      // --- expenses: tagged with their temple -----------------------------------------
      await queryInterface.renameColumn(
        'expenses',
        'project_id',
        'legacy_project_id',
        { transaction },
      );

      // --- data: temples for NEW_TEMPLE projects that had none ---------------------------
      const [orphans] = await run(
        `SELECT p.* FROM projects p
          WHERE p.temple_id IS NULL AND p.project_type = 'NEW_TEMPLE'
          ORDER BY p.created_at, p.id`,
        transaction,
      );
      for (const project of orphans) {
        const slug = await uniqueTempleSlug(run, project.slug, transaction);
        await run(
          `INSERT INTO temples (
             name, slug, description, short_description, address_line1, city, district, state,
             country, postal_code, latitude, longitude, main_image_media_id,
             publication_status, published_at, created_by, updated_by, created_at, updated_at,
             development_status, operational_status, created_from_project_id)
           SELECT p.name, :slug, COALESCE(p.description, p.short_description), p.short_description,
                  p.address_line, p.city, p.district, p.state, p.country, p.postal_code,
                  p.latitude, p.longitude, p.cover_image_media_id,
                  p.publication_status, p.published_at, p.created_by, p.updated_by,
                  p.created_at, now(), ${PROJECT_STAGE_SQL}, 'NOT_OPEN', p.id
             FROM projects p WHERE p.id = :id`,
          transaction,
          { slug, id: project.id },
        );
        await run(
          `UPDATE projects SET temple_id = (SELECT id FROM temples WHERE created_from_project_id = :id)
            WHERE id = :id`,
          transaction,
          { id: project.id },
        );
      }
      await run(
        `UPDATE projects SET merge_note =
           'Not merged: this project has no temple and is not a new-temple project. ' ||
           'Attach it to the right temple in the admin.'
          WHERE temple_id IS NULL`,
        transaction,
      );

      // --- data: fill the temple's development fields -----------------------------------
      // Only when exactly one of its projects has a value for the field and the
      // temple has none (a temple created from a project takes all of them).
      for (const [templeColumn, projectColumn] of PLAN_FIELDS) {
        // A temple created from a project already took its description.
        const skipCreated =
          templeColumn === 'development_plan'
            ? 'AND t.created_from_project_id IS NULL'
            : '';
        await run(
          `UPDATE temples t SET ${templeColumn} = src.value
             FROM (SELECT p.temple_id, (array_agg(p.${projectColumn}))[1] AS value
                     FROM projects p
                    WHERE p.temple_id IS NOT NULL AND p.${projectColumn} IS NOT NULL
                    GROUP BY p.temple_id
                   HAVING COUNT(*) = 1) src
            WHERE t.id = src.temple_id AND t.${templeColumn} IS NULL ${skipCreated}`,
          transaction,
        );
      }
      // The budget as one block, under the same rule.
      await run(
        `UPDATE temples t SET
           estimated_budget = p.estimated_budget, approved_budget = p.approved_budget,
           budget_currency = p.budget_currency, budget_approved_on = p.budget_approved_on,
           budget_notes = p.budget_notes, budget_public = p.budget_public
          FROM projects p
         WHERE p.temple_id = t.id
           AND (p.estimated_budget IS NOT NULL OR p.approved_budget IS NOT NULL)
           AND t.estimated_budget IS NULL AND t.approved_budget IS NULL
           AND (SELECT COUNT(*) FROM projects q
                 WHERE q.temple_id = t.id
                   AND (q.estimated_budget IS NOT NULL OR q.approved_budget IS NOT NULL)) = 1`,
        transaction,
      );
      // A pre-existing temple not built yet takes the finer stage of its only active project.
      await run(
        `UPDATE temples t SET development_status = ${PROJECT_STAGE_SQL}
           FROM projects p
          WHERE p.temple_id = t.id AND t.created_from_project_id IS NULL
            AND t.legacy_status IN ('PLANNED', 'UNDER_CONSTRUCTION')
            AND p.status NOT IN ('CANCELLED', 'COMPLETED', 'MAINTENANCE')
            AND (SELECT COUNT(*) FROM projects q
                  WHERE q.temple_id = t.id
                    AND q.status NOT IN ('CANCELLED', 'COMPLETED', 'MAINTENANCE')) = 1`,
        transaction,
      );

      // --- data: move the children and media of every project with a temple ------------
      for (const table of CHILD_TABLES) {
        await run(
          `UPDATE "${table}" c SET temple_id = p.temple_id
             FROM projects p WHERE p.id = c.legacy_project_id AND p.temple_id IS NOT NULL`,
          transaction,
        );
      }
      // A design principle linked by several projects of one temple: the
      // temple keeps the oldest link; the others stay with their former
      // project only (nothing is deleted).
      await run(
        `UPDATE temple_design_principle_links l SET temple_id = NULL
           FROM temple_design_principle_links k
          WHERE l.temple_id IS NOT NULL AND l.temple_id = k.temple_id
            AND l.design_principle_id = k.design_principle_id
            AND (l.created_at, l.id) > (k.created_at, k.id)`,
        transaction,
      );
      await run(
        'DROP INDEX IF EXISTS "project_design_principles_project_id_design_principle_id_unique"',
        transaction,
      );
      await addIndex(
        queryInterface,
        'temple_design_principle_links',
        ['temple_id', 'design_principle_id'],
        transaction,
        {
          unique: true,
          name: 'temple_design_principle_links_temple_principle_unique',
        },
      );
      await run(
        `INSERT INTO temple_media (temple_id, milestone_id, land_parcel_id, media_id, media_type,
                                   caption, display_order, is_public, legacy_project_media_id,
                                   created_at, updated_at)
         SELECT p.temple_id, pm.milestone_id, pm.land_parcel_id, pm.media_id, pm.media_type,
                pm.caption, pm.display_order, pm.is_public, pm.id, pm.created_at, pm.updated_at
           FROM project_media pm JOIN projects p ON p.id = pm.project_id
          WHERE p.temple_id IS NOT NULL
         ON CONFLICT DO NOTHING`,
        transaction,
      );
      await run(
        `UPDATE expenses e SET temple_id = p.temple_id
           FROM projects p
          WHERE p.id = e.legacy_project_id AND e.temple_id IS NULL AND p.temple_id IS NOT NULL`,
        transaction,
      );
      await run(
        `INSERT INTO audit_logs (action, entity_type, entity_id, changes, metadata)
         SELECT 'temple.legacy_project_merged', 'Temple', p.temple_id,
                jsonb_build_object('project', jsonb_build_object(
                  'name', p.name, 'slug', p.slug, 'projectType', p.project_type,
                  'status', p.status, 'publicationStatus', p.publication_status)),
                jsonb_build_object('legacyProjectId', p.id,
                  'createdTemple', t.created_from_project_id IS NOT DISTINCT FROM p.id)
           FROM projects p JOIN temples t ON t.id = p.temple_id`,
        transaction,
      );
      await run(
        `UPDATE projects SET merged_into_temple_at = now(),
                merge_note = 'Merged into its temple: land, milestones, updates, scope, design principles, media and expenses now belong to the temple.'
          WHERE temple_id IS NOT NULL`,
        transaction,
      );

      // --- constraints on the new temple columns ------------------------------------------
      await addEnumCheck(
        queryInterface,
        'temples',
        'development_status',
        DEVELOPMENT_STATUSES,
        transaction,
      );
      await addEnumCheck(
        queryInterface,
        'temples',
        'operational_status',
        OPERATIONAL_STATUSES,
        transaction,
      );
      await addCheck(
        queryInterface,
        'temples',
        'temples_closure_check',
        `operational_status IN ('TEMPORARILY_CLOSED', 'PERMANENTLY_CLOSED')
           OR (closure_reason IS NULL AND closed_since IS NULL AND expected_reopening_date IS NULL)`,
        transaction,
      );
      await addCheck(
        queryInterface,
        'temples',
        'temples_reopening_check',
        `expected_reopening_date IS NULL OR operational_status = 'TEMPORARILY_CLOSED'`,
        transaction,
      );
      await addCheck(
        queryInterface,
        'temples',
        'temples_dates_check',
        'expected_completion_date IS NULL OR planned_start_date IS NULL OR expected_completion_date >= planned_start_date',
        transaction,
      );
      await addCheck(
        queryInterface,
        'temples',
        'temples_budget_check',
        `(estimated_budget IS NULL OR estimated_budget > 0)
           AND (approved_budget IS NULL OR approved_budget > 0)
           AND (budget_approved_on IS NULL OR approved_budget IS NOT NULL)
           AND ((estimated_budget IS NULL AND approved_budget IS NULL) = (budget_currency IS NULL))
           AND (budget_currency IS NULL OR budget_currency ~ '^[A-Z]{3}$')`,
        transaction,
      );
      await addCheck(
        queryInterface,
        'temples',
        'temples_display_order_check',
        'display_order >= 0',
        transaction,
      );
      await addIndex(
        queryInterface,
        'temples',
        ['development_status'],
        transaction,
      );
      await addIndex(
        queryInterface,
        'temples',
        ['operational_status'],
        transaction,
      );

      // --- permissions ---------------------------------------------------------------------
      for (const [from, to, description] of PERMISSION_RENAMES) {
        // When the seeder already created the new code, move the grants over.
        await run(
          `INSERT INTO role_permissions (role_id, permission_id)
           SELECT rp.role_id, n.id FROM role_permissions rp
             JOIN permissions o ON o.id = rp.permission_id AND o.code = :from
             JOIN permissions n ON n.code = :to
           ON CONFLICT (role_id, permission_id) DO NOTHING`,
          transaction,
          { from, to },
        );
        await run(
          `DELETE FROM permissions WHERE code = :from
              AND EXISTS (SELECT 1 FROM permissions WHERE code = :to)`,
          transaction,
          { from, to },
        );
        await run(
          `UPDATE permissions SET code = :to, description = :description, updated_at = now()
            WHERE code = :from`,
          transaction,
          { from, to, description },
        );
      }
      await run(
        `DELETE FROM permissions WHERE code = 'projects.publish'`,
        transaction,
      );
      await run(
        `UPDATE permissions SET description = :description, updated_at = now()
          WHERE code = 'temples.change_status'`,
        transaction,
        {
          description:
            "Change a temple's visitor availability (open, temporarily or permanently closed) and restore archived temples",
        },
      );
    });
  },

  /**
   * Restores the separate project records. Refuses while the temples hold
   * development records that were created after this migration (they belong to
   * no project and would be lost): move or delete them first.
   */
  async down(queryInterface) {
    const run = (sql, transaction, replacements) =>
      queryInterface.sequelize.query(sql, { transaction, replacements });

    await queryInterface.sequelize.transaction(async (transaction) => {
      for (const table of CHILD_TABLES) {
        const [[{ count }]] = await run(
          `SELECT COUNT(*)::int AS count FROM "${table}" WHERE legacy_project_id IS NULL`,
          transaction,
        );
        if (count > 0) {
          throw new Error(
            `${table} has ${count} row(s) recorded directly on a temple; they cannot be returned to a project`,
          );
        }
      }

      // Permissions back.
      for (const [from, to, description] of PERMISSION_RENAMES) {
        await run(
          `UPDATE permissions SET code = :from, updated_at = now() WHERE code = :to`,
          transaction,
          { from, to, description },
        );
      }

      // Expenses.
      await queryInterface.renameColumn(
        'expenses',
        'legacy_project_id',
        'project_id',
        { transaction },
      );

      // temple_media: drop the copied project media and the new columns.
      await run(
        'DELETE FROM temple_media WHERE legacy_project_media_id IS NOT NULL',
        transaction,
      );
      const [[{ count: developmentMedia }]] = await run(
        `SELECT COUNT(*)::int AS count FROM temple_media
          WHERE media_type <> 'GALLERY' OR milestone_id IS NOT NULL OR land_parcel_id IS NOT NULL OR NOT is_public`,
        transaction,
      );
      if (developmentMedia > 0) {
        throw new Error(
          `temple_media has ${developmentMedia} development item(s) added after the merge; remove them first`,
        );
      }
      await run('DROP INDEX "temple_media_target_media_unique"', transaction);
      await run(
        'ALTER TABLE temple_media DROP CONSTRAINT "temple_media_single_target_check"',
        transaction,
      );
      for (const column of [
        'legacy_project_media_id',
        'is_public',
        'land_parcel_id',
        'milestone_id',
        'media_type',
      ]) {
        await queryInterface.removeColumn('temple_media', column, {
          transaction,
        });
      }
      await addCheck(
        queryInterface,
        'temple_media',
        'temple_media_single_target_check',
        'temple_facility_id IS NULL OR temple_policy_id IS NULL',
        transaction,
      );
      await run(
        `CREATE UNIQUE INDEX "temple_media_target_media_unique" ON "temple_media" (
           temple_id,
           COALESCE(temple_facility_id, ${NIL_UUID}),
           COALESCE(temple_policy_id, ${NIL_UUID}),
           media_id)`,
        transaction,
      );

      // Child tables.
      await run(
        'DROP INDEX IF EXISTS "temple_design_principle_links_temple_principle_unique"',
        transaction,
      );
      for (const table of CHILD_TABLES) {
        await run(
          `ALTER TABLE "${table}" DROP CONSTRAINT "${table}_owner_check"`,
          transaction,
        );
        await queryInterface.removeColumn(table, 'temple_id', { transaction });
        await relinkProjectForeignKey(run, table, 'CASCADE', transaction);
        await run(
          `ALTER TABLE "${table}" ALTER COLUMN legacy_project_id SET NOT NULL`,
          transaction,
        );
        await queryInterface.renameColumn(
          table,
          'legacy_project_id',
          'project_id',
          { transaction },
        );
      }
      await run(
        'DROP INDEX IF EXISTS "land_parcels_legacy_project_id_idx"',
        transaction,
      );
      await addIndex(
        queryInterface,
        'land_parcels',
        ['project_id', 'survey_number'],
        transaction,
        { unique: true },
      );
      await queryInterface.renameColumn(
        'temple_update_media',
        'temple_update_id',
        'project_update_id',
        { transaction },
      );
      await queryInterface.renameTable(
        'temple_update_media',
        'project_update_media',
        { transaction },
      );
      for (const [from, to] of RENAMED) {
        await queryInterface.renameTable(to, from, { transaction });
      }
      await addIndex(
        queryInterface,
        'project_design_principles',
        ['project_id', 'design_principle_id'],
        transaction,
        { unique: true },
      );

      // Projects: unlink the temples this migration created, then delete them.
      await run(
        `UPDATE projects p SET temple_id = NULL
           FROM temples t WHERE t.created_from_project_id = p.id AND p.temple_id = t.id`,
        transaction,
      );
      await run(
        `UPDATE expenses e SET temple_id = NULL
           FROM temples t WHERE t.created_from_project_id IS NOT NULL AND e.temple_id = t.id`,
        transaction,
      );
      await run(
        'DELETE FROM temples WHERE created_from_project_id IS NOT NULL',
        transaction,
      );
      await queryInterface.removeColumn('projects', 'merge_note', {
        transaction,
      });
      await queryInterface.removeColumn('projects', 'merged_into_temple_at', {
        transaction,
      });

      // Temples.
      for (const name of [
        'temples_development_status_check',
        'temples_operational_status_check',
        'temples_closure_check',
        'temples_reopening_check',
        'temples_dates_check',
        'temples_budget_check',
        'temples_display_order_check',
      ]) {
        await run(`ALTER TABLE temples DROP CONSTRAINT "${name}"`, transaction);
      }
      await run(
        `UPDATE temples SET legacy_status = COALESCE(legacy_status, CASE development_status
            WHEN 'COMPLETED' THEN CASE operational_status WHEN 'OPEN' THEN 'ACTIVE' ELSE 'CLOSED' END
            WHEN 'UNDER_RENOVATION' THEN 'UNDER_RENOVATION'
            WHEN 'UNDER_CONSTRUCTION' THEN 'UNDER_CONSTRUCTION'
            ELSE 'PLANNED' END)`,
        transaction,
      );
      await run(
        `UPDATE temples SET address_line1 = COALESCE(address_line1, ''), city = COALESCE(city, ''),
                            state = COALESCE(state, ''), country = COALESCE(country, 'India')`,
        transaction,
      );
      for (const column of [
        'created_from_project_id',
        'display_order',
        'internal_notes',
        'development_manager_id',
        'budget_public',
        'budget_notes',
        'budget_currency',
        'approved_budget',
        'estimated_budget',
        'budget_approved_on',
        'actual_completion_date',
        'expected_completion_date',
        'planned_start_date',
        'development_plan',
        'objectives',
        'purpose',
        'mission',
        'vision',
        'short_description',
        'expected_reopening_date',
        'closed_since',
        'closure_reason',
        'operational_status',
        'development_status',
      ]) {
        await queryInterface.removeColumn('temples', column, { transaction });
      }
      await run(
        `ALTER TABLE temples ALTER COLUMN address_line1 SET NOT NULL,
                             ALTER COLUMN city SET NOT NULL,
                             ALTER COLUMN state SET NOT NULL,
                             ALTER COLUMN country SET NOT NULL,
                             ALTER COLUMN legacy_status SET NOT NULL,
                             ALTER COLUMN legacy_status SET DEFAULT 'PLANNED'`,
        transaction,
      );
      await queryInterface.renameColumn('temples', 'legacy_status', 'status', {
        transaction,
      });
    });
  },
};

/**
 * Recreates the foreign key from table.legacy_project_id to projects with the
 * given ON DELETE rule (its name is kept).
 */
async function relinkProjectForeignKey(run, table, onDelete, transaction) {
  const [rows] = await run(
    `SELECT c.conname FROM pg_constraint c
       JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
      WHERE c.contype = 'f' AND c.conrelid = :table::regclass
        AND c.confrelid = 'projects'::regclass AND a.attname = 'legacy_project_id'`,
    transaction,
    { table },
  );
  for (const { conname } of rows) {
    await run(
      `ALTER TABLE "${table}" DROP CONSTRAINT "${conname}"`,
      transaction,
    );
    await run(
      `ALTER TABLE "${table}" ADD CONSTRAINT "${conname}" FOREIGN KEY (legacy_project_id)
         REFERENCES projects (id) ON UPDATE CASCADE ON DELETE ${onDelete}`,
      transaction,
    );
  }
}

/** The project's slug, or slug-2, slug-3 ... when a temple already has it. */
async function uniqueTempleSlug(run, base, transaction) {
  for (let n = 1; ; n += 1) {
    const candidate = n === 1 ? base : `${base}-${n}`;
    const [rows] = await run(
      'SELECT 1 FROM temples WHERE slug = :slug',
      transaction,
      { slug: candidate },
    );
    if (rows.length === 0) return candidate;
  }
}
