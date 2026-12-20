'use strict';

const {
  uuidPrimaryKey,
  createdAt,
  timestamps,
  foreignKey,
  addCheck,
  addIndex,
} = require('../utils/migration.helpers');

/**
 * Role-based access control: roles, permissions and the two join tables, and
 * the move from the single `users.role` ENUM column to `user_roles`.
 *
 * Existing role assignments are preserved:
 *   SUPER_ADMIN -> SUPER_ADMIN, ADMIN -> ADMIN,
 *   TEMPLE_MANAGER -> PROJECT_MANAGER, CONTENT_MANAGER -> CONTENT_EDITOR,
 *   USER -> no role (a signed-in account without administrative access).
 * `down` restores the column from the highest-ranked assigned role.
 */
const LEGACY_TO_ROLE = {
  SUPER_ADMIN: { code: 'SUPER_ADMIN', name: 'Super Admin' },
  ADMIN: { code: 'ADMIN', name: 'Admin' },
  TEMPLE_MANAGER: { code: 'PROJECT_MANAGER', name: 'Project Manager' },
  CONTENT_MANAGER: { code: 'CONTENT_EDITOR', name: 'Content Editor' },
};
const LEGACY_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'TEMPLE_MANAGER',
  'CONTENT_MANAGER',
  'USER',
];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable(
        'roles',
        {
          id: uuidPrimaryKey(Sequelize),
          code: { type: Sequelize.STRING(50), allowNull: false },
          name: { type: Sequelize.STRING(100), allowNull: false },
          description: { type: Sequelize.TEXT, allowNull: true },
          is_system: {
            type: Sequelize.BOOLEAN,
            allowNull: false,
            defaultValue: false,
          },
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addIndex(queryInterface, 'roles', ['code'], transaction, {
        unique: true,
      });
      await addCheck(
        queryInterface,
        'roles',
        'roles_code_format_check',
        "code ~ '^[A-Z][A-Z0-9_]{1,49}$'",
        transaction,
      );

      await queryInterface.createTable(
        'permissions',
        {
          id: uuidPrimaryKey(Sequelize),
          code: { type: Sequelize.STRING(100), allowNull: false },
          description: { type: Sequelize.TEXT, allowNull: true },
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addIndex(queryInterface, 'permissions', ['code'], transaction, {
        unique: true,
      });
      await addCheck(
        queryInterface,
        'permissions',
        'permissions_code_format_check',
        "code ~ '^[a-z][a-z0-9_]*(\\.[a-z][a-z0-9_]*)+$'",
        transaction,
      );

      await queryInterface.createTable(
        'role_permissions',
        {
          id: uuidPrimaryKey(Sequelize),
          role_id: foreignKey(Sequelize, 'roles', { onDelete: 'CASCADE' }),
          permission_id: foreignKey(Sequelize, 'permissions', {
            onDelete: 'CASCADE',
          }),
          ...createdAt(Sequelize),
        },
        { transaction },
      );
      await addIndex(
        queryInterface,
        'role_permissions',
        ['role_id', 'permission_id'],
        transaction,
        { unique: true },
      );
      await addIndex(
        queryInterface,
        'role_permissions',
        ['permission_id'],
        transaction,
      );

      await queryInterface.createTable(
        'user_roles',
        {
          id: uuidPrimaryKey(Sequelize),
          user_id: foreignKey(Sequelize, 'users', { onDelete: 'CASCADE' }),
          // A role cannot be deleted while it is assigned.
          role_id: foreignKey(Sequelize, 'roles', { onDelete: 'RESTRICT' }),
          assigned_by: foreignKey(Sequelize, 'users', {
            allowNull: true,
            onDelete: 'SET NULL',
          }),
          ...createdAt(Sequelize),
        },
        { transaction },
      );
      await addIndex(
        queryInterface,
        'user_roles',
        ['user_id', 'role_id'],
        transaction,
        { unique: true },
      );
      await addIndex(queryInterface, 'user_roles', ['role_id'], transaction);

      // --- data: users.role -> user_roles ----------------------------------
      const [present] = await queryInterface.sequelize.query(
        `SELECT DISTINCT role::text AS role FROM users WHERE role::text <> 'USER'`,
        { transaction },
      );
      for (const { role } of present) {
        const target = LEGACY_TO_ROLE[role];
        if (!target) continue;
        await queryInterface.sequelize.query(
          `INSERT INTO roles (code, name, is_system) VALUES (:code, :name, true)
           ON CONFLICT (code) DO NOTHING`,
          { replacements: target, transaction },
        );
        await queryInterface.sequelize.query(
          `INSERT INTO user_roles (user_id, role_id)
           SELECT u.id, r.id FROM users u JOIN roles r ON r.code = :code
           WHERE u.role::text = :legacy
           ON CONFLICT (user_id, role_id) DO NOTHING`,
          { replacements: { code: target.code, legacy: role }, transaction },
        );
      }

      await queryInterface.removeColumn('users', 'role', { transaction });
      await queryInterface.sequelize.query(
        'DROP TYPE IF EXISTS "enum_users_role"',
        { transaction },
      );
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(
        `CREATE TYPE "enum_users_role" AS ENUM (${LEGACY_ROLES.map((r) => `'${r}'`).join(', ')})`,
        { transaction },
      );
      await queryInterface.sequelize.query(
        `ALTER TABLE users ADD COLUMN role "enum_users_role" NOT NULL DEFAULT 'USER'`,
        { transaction },
      );
      await queryInterface.sequelize.query(
        `UPDATE users u SET role = m.legacy::"enum_users_role"
         FROM (
           SELECT DISTINCT ON (ur.user_id) ur.user_id,
             CASE r.code
               WHEN 'SUPER_ADMIN' THEN 'SUPER_ADMIN'
               WHEN 'ADMIN' THEN 'ADMIN'
               WHEN 'PROJECT_MANAGER' THEN 'TEMPLE_MANAGER'
               WHEN 'CONTENT_EDITOR' THEN 'CONTENT_MANAGER'
               ELSE 'USER'
             END AS legacy
           FROM user_roles ur JOIN roles r ON r.id = ur.role_id
           ORDER BY ur.user_id,
             CASE r.code
               WHEN 'SUPER_ADMIN' THEN 1 WHEN 'ADMIN' THEN 2
               WHEN 'PROJECT_MANAGER' THEN 3 WHEN 'CONTENT_EDITOR' THEN 4 ELSE 5
             END
         ) m
         WHERE m.user_id = u.id`,
        { transaction },
      );
      await queryInterface.addIndex('users', ['role'], {
        name: 'users_role_idx',
        transaction,
      });

      await queryInterface.dropTable('user_roles', { transaction });
      await queryInterface.dropTable('role_permissions', { transaction });
      await queryInterface.dropTable('permissions', { transaction });
      await queryInterface.dropTable('roles', { transaction });
    });
  },
};
