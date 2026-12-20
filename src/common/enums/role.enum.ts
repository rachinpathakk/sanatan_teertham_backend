/**
 * The system roles created by the RBAC seeder
 * (src/database/seed-data/rbac.json). Roles are rows in the `roles` table, so
 * administrators can add custom roles at runtime; these codes are the ones the
 * code base may refer to directly.
 *
 * Authorization is decided by permissions, not by role names: prefer
 * `@RequirePermissions(...)` over `@Roles(...)` on routes. No role (not even
 * SUPER_ADMIN) bypasses permission checks implicitly.
 */
export enum SystemRole {
  SuperAdmin = 'SUPER_ADMIN',
  Admin = 'ADMIN',
  Accountant = 'ACCOUNTANT',
  ProjectManager = 'PROJECT_MANAGER',
  ContentEditor = 'CONTENT_EDITOR',
}
