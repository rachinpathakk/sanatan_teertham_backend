import { SetMetadata } from '@nestjs/common';

import { ROLES_KEY } from '../constants/app.constants';
import type { SystemRole } from '../enums/role.enum';

/**
 * Restricts a route to users holding ANY of the given roles (role codes).
 * Method-level roles override controller-level roles.
 *
 * Prefer `@RequirePermissions()`: permissions can be re-assigned to roles at
 * runtime without code changes, role names cannot. No role bypasses this check.
 */
export const Roles = (
  ...roles: Array<SystemRole | string>
): MethodDecorator & ClassDecorator => SetMetadata(ROLES_KEY, roles);
