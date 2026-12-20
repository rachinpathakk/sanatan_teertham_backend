'use strict';

const { addCheck, addEnumCheck } = require('../utils/migration.helpers');
const articleCategories = require('../seed-data/article-categories.json');

/*
 * ONE EVENTS MODULE, AND NO DRAFTS
 *
 * Events
 *   - kind: EVENT, or ANNOUNCEMENT (news, notices), which needs no date;
 *   - the end is optional; the entry types are FREE, REGISTRATION_REQUIRED and
 *     PAID (a FREE_ENTRY event that needed registration becomes
 *     REGISTRATION_REQUIRED);
 *   - a custom location needs only its name.
 * News articles
 *   - every PUBLISHED article of the NEWS section is copied into events as an
 *     ANNOUNCEMENT with the same address, text, image and date
 *     (events.legacy_article_id). The article itself stays, ARCHIVED.
 * No drafts
 *   - DRAFT no longer exists for events, articles, pages and temple updates.
 *     Nothing that was unfinished is published: a draft article, page or update
 *     becomes ARCHIVED (hidden; an administrator can show or delete it), and a
 *     draft event becomes CANCELLED without ever having been public. The old
 *     status is kept in legacy_status.
 * Article categories: the trust's topics are added when missing.
 * Permissions: SUPER_ADMIN may create and manage events.
 *
 * Down restores the old values and removes the copied announcements; an
 * announcement created since cannot be represented and stops it.
 */

const OLD_EVENT_STATUSES = [
  'DRAFT',
  'PUBLISHED',
  'REGISTRATION_OPEN',
  'REGISTRATION_CLOSED',
  'COMPLETED',
  'CANCELLED',
];
const OLD_ENTRY_TYPES = [
  'FREE_ENTRY',
  'REGISTRATION_REQUIRED',
  'PAID_REGISTRATION',
];
const DRAFT_REASON = 'Draft event from before drafts were removed';

/** [table, its publication column, the name of that column's CHECK]. */
const DOCUMENTS = [
  ['articles', 'status', 'articles_status_check'],
  ['pages', 'status', 'pages_status_check'],
  [
    'temple_updates',
    'publication_status',
    'project_updates_publication_status_check',
  ],
];

const EVENT_PERMISSIONS = [
  'events.create',
  'events.update',
  'events.publish',
  'events.cancel',
  'events.delete',
  'event_registrations.manage',
];
const DESCRIPTIONS = [
  ['events.publish', 'Open and close registration and complete events'],
  ['events.delete', 'Delete events and announcements without registrations'],
];

const TEMPLE_VENUE = "(venue_type = 'TEMPLE' AND temple_id IS NOT NULL)";
const OLD_VENUE_CHECK = `${TEMPLE_VENUE} OR (venue_type = 'CUSTOM' AND temple_id IS NULL AND venue_name IS NOT NULL AND address IS NOT NULL AND city IS NOT NULL AND state IS NOT NULL AND country IS NOT NULL)`;
const NEW_VENUE_CHECK = `${TEMPLE_VENUE} OR (venue_type = 'CUSTOM' AND temple_id IS NULL AND venue_name IS NOT NULL)`;

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const run = (sql, replacements) =>
        queryInterface.sequelize.query(sql, { transaction, replacements });
      const dropCheck = (table, name) =>
        queryInterface.removeConstraint(table, name, { transaction });
      const add = (table, column, definition) =>
        queryInterface.addColumn(table, column, definition, { transaction });
      const check = (table, name, expression) =>
        addCheck(queryInterface, table, name, expression, transaction);
      const enumCheck = (table, column, values) =>
        addEnumCheck(queryInterface, table, column, values, transaction);

      // --- events -----------------------------------------------------------
      await add('events', 'kind', {
        type: Sequelize.STRING(15),
        allowNull: false,
        defaultValue: 'EVENT',
      });
      await add('events', 'legacy_status', {
        type: Sequelize.STRING(30),
        allowNull: true,
      });
      await add('events', 'legacy_article_id', {
        type: Sequelize.UUID,
        allowNull: true,
        references: { model: 'articles', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      });
      await enumCheck('events', 'kind', ['EVENT', 'ANNOUNCEMENT']);
      await dropCheck('events', 'events_dates_check');
      await run(
        'ALTER TABLE events ALTER COLUMN start_date_time DROP NOT NULL, ALTER COLUMN end_date_time DROP NOT NULL',
      );
      await check(
        'events',
        'events_dates_check',
        "(kind = 'ANNOUNCEMENT' OR start_date_time IS NOT NULL) AND (end_date_time IS NULL OR (start_date_time IS NOT NULL AND end_date_time > start_date_time))",
      );

      await dropCheck('events', 'events_entry_type_check');
      await dropCheck('events', 'events_entry_registration_check');
      await run(
        `UPDATE events SET entry_type = CASE
            WHEN entry_type = 'PAID_REGISTRATION' THEN 'PAID'
            WHEN entry_type = 'FREE_ENTRY' AND NOT registration_required THEN 'FREE'
            ELSE 'REGISTRATION_REQUIRED' END`,
      );
      await enumCheck('events', 'entry_type', [
        'FREE',
        'REGISTRATION_REQUIRED',
        'PAID',
      ]);
      await check(
        'events',
        'events_entry_registration_check',
        "registration_required = (entry_type <> 'FREE') AND (kind = 'EVENT' OR entry_type = 'FREE')",
      );
      await run(
        `ALTER TABLE events ALTER COLUMN event_type SET DEFAULT 'OTHER', ALTER COLUMN entry_type SET DEFAULT 'FREE'`,
      );

      await dropCheck('events', 'events_status_check');
      await run(
        `UPDATE events SET legacy_status = status, status = 'CANCELLED', published_at = NULL,
                cancelled_at = now(), cancellation_reason = :reason
          WHERE status = 'DRAFT'`,
        { reason: DRAFT_REASON },
      );
      await enumCheck(
        'events',
        'status',
        OLD_EVENT_STATUSES.filter((status) => status !== 'DRAFT'),
      );
      await run(
        `ALTER TABLE events ALTER COLUMN status SET DEFAULT 'PUBLISHED'`,
      );

      await dropCheck('event_venues', 'event_venues_type_fields_check');
      await check(
        'event_venues',
        'event_venues_type_fields_check',
        NEW_VENUE_CHECK,
      );

      // --- news articles become announcements -------------------------------
      await run(
        `INSERT INTO events (kind, title, slug, short_description, description, event_type, entry_type,
                             registration_required, status, featured_image_media_id, published_at,
                             created_by, updated_by, created_at, updated_at, legacy_article_id)
         SELECT 'ANNOUNCEMENT', a.title,
                CASE WHEN EXISTS (SELECT 1 FROM events e WHERE e.slug = a.slug)
                     THEN rtrim(left(a.slug, 185), '-') || '-' || left(a.id::text, 8) ELSE a.slug END,
                a.excerpt, a.content, 'OTHER', 'FREE', false, 'PUBLISHED', a.featured_image_media_id,
                a.published_at, a.created_by, a.updated_by, a.created_at, a.updated_at, a.id
           FROM articles a WHERE a.section = 'NEWS' AND a.status = 'PUBLISHED'`,
      );

      // --- no drafts --------------------------------------------------------
      for (const [table, column, name] of DOCUMENTS) {
        await add(table, 'legacy_status', {
          type: Sequelize.STRING(10),
          allowNull: true,
        });
        await dropCheck(table, name);
        const copied =
          table === 'articles'
            ? "OR (section = 'NEWS' AND status = 'PUBLISHED')"
            : '';
        await run(
          `UPDATE ${table} SET legacy_status = ${column}, ${column} = 'ARCHIVED'
            WHERE ${column} = 'DRAFT' ${copied}`,
        );
        await check(table, name, `${column} IN ('PUBLISHED', 'ARCHIVED')`);
        await run(
          `ALTER TABLE ${table} ALTER COLUMN ${column} SET DEFAULT 'PUBLISHED'`,
        );
      }
      await run(
        `ALTER TABLE articles ALTER COLUMN section SET DEFAULT 'INSIGHT'`,
      );

      for (const [index, category] of articleCategories.entries())
        await run(
          `INSERT INTO categories (name, slug, description, display_order)
           VALUES (:name, :slug, :description, :displayOrder) ON CONFLICT DO NOTHING`,
          { ...category, displayOrder: (index + 1) * 10 },
        );

      // --- permissions ------------------------------------------------------
      await run(
        `INSERT INTO role_permissions (role_id, permission_id)
         SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
          WHERE r.code = 'SUPER_ADMIN' AND p.code IN (:codes)
         ON CONFLICT (role_id, permission_id) DO NOTHING`,
        { codes: EVENT_PERMISSIONS },
      );
      for (const [code, description] of DESCRIPTIONS)
        await run(
          'UPDATE permissions SET description = :description, updated_at = now() WHERE code = :code',
          { code, description },
        );
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const run = (sql, replacements) =>
        queryInterface.sequelize.query(sql, { transaction, replacements });
      const dropCheck = (table, name) =>
        queryInterface.removeConstraint(table, name, { transaction });
      const check = (table, name, expression) =>
        addCheck(queryInterface, table, name, expression, transaction);
      const enumCheck = (table, column, values) =>
        addEnumCheck(queryInterface, table, column, values, transaction);

      const [[{ count }]] = await run(
        `SELECT COUNT(*)::int AS count FROM events WHERE kind = 'ANNOUNCEMENT' AND legacy_article_id IS NULL`,
      );
      if (count > 0)
        throw new Error(
          `events has ${count} announcement(s) created after this migration; remove them first`,
        );

      await run(
        `DELETE FROM role_permissions USING roles r, permissions p
          WHERE role_id = r.id AND permission_id = p.id
            AND r.code = 'SUPER_ADMIN' AND p.code IN (:codes)`,
        { codes: EVENT_PERMISSIONS },
      );

      await run(`ALTER TABLE articles ALTER COLUMN section SET DEFAULT 'NEWS'`);
      for (const [table, column, name] of DOCUMENTS) {
        await dropCheck(table, name);
        await run(
          `UPDATE ${table} SET ${column} = legacy_status
            WHERE legacy_status IS NOT NULL AND ${column} = 'ARCHIVED'`,
        );
        await check(
          table,
          name,
          `${column} IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')`,
        );
        await run(
          `ALTER TABLE ${table} ALTER COLUMN ${column} SET DEFAULT 'DRAFT'`,
        );
        await queryInterface.removeColumn(table, 'legacy_status', {
          transaction,
        });
      }

      await run(
        `DELETE FROM events WHERE kind = 'ANNOUNCEMENT' AND legacy_article_id IS NOT NULL`,
      );
      await run(
        `UPDATE event_venues SET address = COALESCE(address, '-'), city = COALESCE(city, '-'),
                state = COALESCE(state, '-'), country = COALESCE(country, '-') WHERE venue_type = 'CUSTOM'`,
      );
      await dropCheck('event_venues', 'event_venues_type_fields_check');
      await check(
        'event_venues',
        'event_venues_type_fields_check',
        OLD_VENUE_CHECK,
      );
      await dropCheck('events', 'events_status_check');
      await run(
        `UPDATE events SET status = 'DRAFT', cancelled_at = NULL, cancellation_reason = NULL
          WHERE legacy_status = 'DRAFT' AND status = 'CANCELLED' AND published_at IS NULL`,
      );
      await enumCheck('events', 'status', OLD_EVENT_STATUSES);
      await dropCheck('events', 'events_entry_registration_check');
      await dropCheck('events', 'events_entry_type_check');
      await run(
        `UPDATE events SET entry_type = CASE entry_type
            WHEN 'PAID' THEN 'PAID_REGISTRATION' WHEN 'FREE' THEN 'FREE_ENTRY' ELSE entry_type END`,
      );
      await enumCheck('events', 'entry_type', OLD_ENTRY_TYPES);
      await check(
        'events',
        'events_entry_registration_check',
        "entry_type = 'FREE_ENTRY' OR registration_required",
      );
      await dropCheck('events', 'events_dates_check');
      await run(
        `UPDATE events SET end_date_time = start_date_time + interval '1 hour' WHERE end_date_time IS NULL`,
      );
      await run(
        `ALTER TABLE events ALTER COLUMN start_date_time SET NOT NULL, ALTER COLUMN end_date_time SET NOT NULL,
                ALTER COLUMN event_type DROP DEFAULT, ALTER COLUMN entry_type DROP DEFAULT,
                ALTER COLUMN status SET DEFAULT 'DRAFT'`,
      );
      await check(
        'events',
        'events_dates_check',
        'end_date_time > start_date_time',
      );
      for (const column of ['legacy_article_id', 'legacy_status', 'kind'])
        await queryInterface.removeColumn('events', column, { transaction });
    });
  },
};
