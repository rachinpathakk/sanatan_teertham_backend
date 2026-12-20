import {
  Injectable,
  Logger,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { ROLES_KEY } from '../../../common/constants/app.constants';
import { ErrorCode } from '../../../common/constants/error-codes';
import {
  AuthenticationException,
  AuthorizationException,
} from '../../../common/exceptions/app.exception';
import type { AppRequest } from '../../../shared/types/request.types';

/**
 * Global guard enforcing @Roles(). Runs after JwtAuthGuard.
 *   - No @Roles() metadata: any authenticated user may proceed.
 *   - Otherwise the user must hold at least one of the listed roles.
 * No role bypasses the check (SUPER_ADMIN included). Most routes use
 * @RequirePermissions() instead, enforced by PermissionsGuard.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  private readonly logger = new Logger(RolesGuard.name);

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<
      string[] | undefined
    >(ROLES_KEY, [context.getHandler(), context.getClass()]);
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AppRequest>();
    const user = request.user;
    if (!user) {
      throw new AuthenticationException();
    }

    if (user.roles.some((role) => requiredRoles.includes(role))) {
      return true;
    }

    this.logger.warn(
      {
        event: 'authz.denied',
        userId: user.id,
        roles: user.roles,
        requiredRoles,
        path: request.originalUrl,
      },
      'Access denied: insufficient role',
    );
    throw new AuthorizationException(
      'You do not have permission to perform this action',
      ErrorCode.InsufficientRole,
    );
  }
}
