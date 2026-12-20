/**
 * The principal attached to `request.user` on protected routes. JwtAuthGuard
 * builds it from the access token's subject and the CURRENT database state
 * (account status, roles, permissions), so deactivating a user or changing a
 * role takes effect on their next request, not when their token expires.
 */
export interface AuthenticatedUser {
  id: string;
  email: string;
  /** Role codes, e.g. ['ADMIN']. */
  roles: string[];
  /** Permission codes granted through any role, e.g. ['events.create']. */
  permissions: string[];
}
