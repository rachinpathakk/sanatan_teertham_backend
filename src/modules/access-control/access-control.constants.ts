import { PermissionCode } from '../../common/enums/permission.enum';

/**
 * Permissions the SUPER_ADMIN role must always keep, so nobody can lock the
 * organisation out of user and role administration.
 */
export const SUPER_ADMIN_LOCKED_PERMISSIONS: readonly PermissionCode[] = [
  PermissionCode.UsersRead,
  PermissionCode.UsersAssignRoles,
  PermissionCode.RolesRead,
  PermissionCode.RolesManage,
];
