'use strict';

const { randomUUID } = require('node:crypto');

const argon2 = require('argon2');

/**
 * Creates the first SUPER_ADMIN account from SEED_SUPER_ADMIN_EMAIL and
 * SEED_SUPER_ADMIN_PASSWORD and assigns it the SUPER_ADMIN role. Runs after the
 * roles seeder. Skipped (not failed) when the variables are unset, and
 * idempotent: an existing account keeps its password and gains the role.
 * Change the password after the first login in any shared environment.
 */
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    const email = (process.env.SEED_SUPER_ADMIN_EMAIL || '')
      .trim()
      .toLowerCase();
    const password = process.env.SEED_SUPER_ADMIN_PASSWORD || '';

    if (!email || !password) {
      console.warn(
        '[seed] SEED_SUPER_ADMIN_EMAIL / SEED_SUPER_ADMIN_PASSWORD not set; skipping super admin',
      );
      return;
    }
    if (password.length < 8) {
      throw new Error(
        '[seed] SEED_SUPER_ADMIN_PASSWORD must be at least 8 characters',
      );
    }

    // Same Argon2id parameters as PasswordService.
    const passwordHash = await argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });

    await queryInterface.sequelize.transaction(async (transaction) => {
      const [roles] = await queryInterface.sequelize.query(
        `SELECT id FROM roles WHERE code = 'SUPER_ADMIN'`,
        {
          transaction,
        },
      );
      if (roles.length === 0) {
        throw new Error(
          '[seed] Role SUPER_ADMIN is missing; run the roles-and-permissions seeder first',
        );
      }

      await queryInterface.sequelize.query(
        `INSERT INTO users (id, email, password_hash, first_name, last_name, is_active, created_at, updated_at)
         VALUES (:id, :email, :passwordHash, 'Super', 'Admin', true, now(), now())
         ON CONFLICT (email) DO NOTHING`,
        {
          replacements: { id: randomUUID(), email, passwordHash },
          transaction,
        },
      );
      await queryInterface.sequelize.query(
        `INSERT INTO user_roles (user_id, role_id)
         SELECT u.id, :roleId FROM users u WHERE u.email = :email
         ON CONFLICT (user_id, role_id) DO NOTHING`,
        { replacements: { roleId: roles[0].id, email }, transaction },
      );
    });
  },

  // Removes the role assignment only: the account may already own history.
  async down(queryInterface) {
    const email = (process.env.SEED_SUPER_ADMIN_EMAIL || '')
      .trim()
      .toLowerCase();
    if (!email) return;
    await queryInterface.sequelize.query(
      `DELETE FROM user_roles ur USING users u, roles r
       WHERE ur.user_id = u.id AND ur.role_id = r.id AND u.email = :email AND r.code = 'SUPER_ADMIN'`,
      { replacements: { email } },
    );
  },
};
