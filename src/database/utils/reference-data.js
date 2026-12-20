'use strict';

/**
 * Static reference data: the RBAC catalogue (permissions, system roles and
 * their default grants), expense categories, the facility catalogue and the
 * temple design principles and the article categories. The data lives in ../seed-data/*.json.
 *
 * Used by the seeders and by the test suite, which re-seeds after truncating.
 * Every function is idempotent and additive: it inserts what is missing and
 * never deletes or overwrites what administrators have changed since, apart
 * from refreshing the descriptions of system permissions and roles.
 *
 * The seeders are tracked in `sequelize_seeds`, so each runs once per
 * database. To add or change reference data later, write a new seeder.
 */

const rbac = require('../seed-data/rbac.json');
const expenseCategories = require('../seed-data/expense-categories.json');
const articleCategories = require('../seed-data/article-categories.json');
const facilities = require('../seed-data/facilities.json');
const designPrinciples = require('../seed-data/temple-design-principles.json');

/** Expands a role's grant list ("*" = every permission) and checks every code. */
function resolveRolePermissions(
  role,
  allCodes = rbac.permissions.map((p) => p.code),
) {
  const known = new Set(allCodes);
  const excluded = new Set(role.excludedPermissions || []);
  const granted = role.permissions.includes('*') ? allCodes : role.permissions;
  for (const code of [...granted, ...excluded]) {
    if (!known.has(code)) {
      throw new Error(
        `[seed] Role ${role.code} references unknown permission "${code}"`,
      );
    }
  }
  return granted.filter((code) => !excluded.has(code));
}

async function seedRbac(sequelize, transaction) {
  for (const permission of rbac.permissions) {
    await sequelize.query(
      `INSERT INTO permissions (code, description) VALUES (:code, :description)
       ON CONFLICT (code) DO UPDATE SET description = EXCLUDED.description, updated_at = now()`,
      { replacements: permission, transaction },
    );
  }

  for (const role of rbac.roles) {
    await sequelize.query(
      `INSERT INTO roles (code, name, description, is_system) VALUES (:code, :name, :description, true)
       ON CONFLICT (code) DO UPDATE
         SET name = EXCLUDED.name, description = EXCLUDED.description, is_system = true, updated_at = now()`,
      {
        replacements: {
          code: role.code,
          name: role.name,
          description: role.description,
        },
        transaction,
      },
    );
    const codes = resolveRolePermissions(role);
    if (codes.length === 0) continue;
    await sequelize.query(
      `INSERT INTO role_permissions (role_id, permission_id)
       SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
       WHERE r.code = :role AND p.code IN (:codes)
       ON CONFLICT (role_id, permission_id) DO NOTHING`,
      { replacements: { role: role.code, codes }, transaction },
    );
  }
}

async function seedExpenseCategories(sequelize, transaction) {
  for (const category of expenseCategories) {
    await sequelize.query(
      `INSERT INTO expense_categories (code, name, description) VALUES (:code, :name, :description)
       ON CONFLICT DO NOTHING`,
      { replacements: { description: null, ...category }, transaction },
    );
  }
}

async function seedFacilities(sequelize, transaction) {
  for (const [index, facility] of facilities.entries()) {
    await sequelize.query(
      `INSERT INTO facilities (code, name, category, description, display_order)
       VALUES (:code, :name, :category, :description, :displayOrder)
       ON CONFLICT DO NOTHING`,
      {
        replacements: {
          description: null,
          ...facility,
          displayOrder: (index + 1) * 10,
        },
        transaction,
      },
    );
  }
}

async function seedDesignPrinciples(sequelize, transaction) {
  for (const [index, principle] of designPrinciples.entries()) {
    await sequelize.query(
      `INSERT INTO temple_design_principles (code, title, description, display_order)
       VALUES (:code, :title, :description, :displayOrder)
       ON CONFLICT DO NOTHING`,
      {
        replacements: { ...principle, displayOrder: (index + 1) * 10 },
        transaction,
      },
    );
  }
}

async function seedArticleCategories(sequelize, transaction) {
  for (const [index, category] of articleCategories.entries()) {
    await sequelize.query(
      `INSERT INTO categories (name, slug, description, display_order)
       VALUES (:name, :slug, :description, :displayOrder)
       ON CONFLICT DO NOTHING`,
      {
        replacements: { ...category, displayOrder: (index + 1) * 10 },
        transaction,
      },
    );
  }
}

/** Everything above, in dependency order. Used by the test suite. */
async function seedAllReferenceData(sequelize, transaction) {
  await seedRbac(sequelize, transaction);
  await seedExpenseCategories(sequelize, transaction);
  await seedFacilities(sequelize, transaction);
  await seedDesignPrinciples(sequelize, transaction);
  await seedArticleCategories(sequelize, transaction);
}

module.exports = {
  rbac,
  expenseCategories,
  facilities,
  designPrinciples,
  articleCategories,
  resolveRolePermissions,
  seedRbac,
  seedExpenseCategories,
  seedFacilities,
  seedDesignPrinciples,
  seedArticleCategories,
  seedAllReferenceData,
};
