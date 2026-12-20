/**
 * Every permission the API checks, as `<resource>.<action>`.
 *
 * The same list (with descriptions and the default role grants) is seeded from
 * src/database/seed-data/rbac.json; a unit test keeps both in sync. To add a
 * permission: add it here AND to rbac.json, then ship a seeder (or re-run the
 * RBAC seeder) so the row exists in the database.
 */
export enum PermissionCode {
  // Identity and access
  UsersRead = 'users.read',
  UsersManage = 'users.manage',
  UsersAssignRoles = 'users.assign_roles',
  RolesRead = 'roles.read',
  RolesManage = 'roles.manage',
  AuditLogsRead = 'audit_logs.read',

  // Media library
  MediaRead = 'media.read',
  MediaUpload = 'media.upload',
  MediaManage = 'media.manage',

  // Governance
  TrusteesRead = 'trustees.read',
  TrusteesManage = 'trustees.manage',
  TrustDocumentsRead = 'trust_documents.read',
  TrustDocumentsManage = 'trust_documents.manage',

  // Temples and facilities
  TemplesRead = 'temples.read',
  TemplesManage = 'temples.manage',
  TemplesChangeStatus = 'temples.change_status',
  TemplesDelete = 'temples.delete',
  FacilitiesManage = 'facilities.manage',

  // Temple development (plan, milestones, progress, budget): part of the temple record
  TempleDevelopmentRead = 'temple_development.read',
  TempleDevelopmentManage = 'temple_development.manage',
  TempleBudgetsManage = 'temple_budgets.manage',
  TempleProgressManage = 'temple_progress.manage',
  DesignPrinciplesManage = 'design_principles.manage',

  // Finance
  DonationsRead = 'donations.read',
  DonationsManage = 'donations.manage',
  ExpensesRead = 'expenses.read',
  ExpensesManage = 'expenses.manage',
  ExpenseCategoriesManage = 'expense_categories.manage',
  FinanceRead = 'finance.read',

  // Events
  EventsRead = 'events.read',
  EventsCreate = 'events.create',
  EventsUpdate = 'events.update',
  EventsPublish = 'events.publish',
  EventsCancel = 'events.cancel',
  EventsDelete = 'events.delete',
  EventRegistrationsRead = 'event_registrations.read',
  EventRegistrationsManage = 'event_registrations.manage',
  EventPaymentsRead = 'event_payments.read',

  // Website content
  ContentRead = 'content.read',
  ContentManage = 'content.manage',
  ContentPublish = 'content.publish',

  // Communication
  ContactInquiriesRead = 'contact_inquiries.read',
  ContactInquiriesManage = 'contact_inquiries.manage',
  ComplaintsRead = 'complaints.read',
  ComplaintsManage = 'complaints.manage',
}
