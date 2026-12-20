import {
  Injectable,
  Logger,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { PERMISSIONS_KEY } from '../../../common/constants/app.constants';
import { ErrorCode } from '../../../common/constants/error-codes';
import type { PermissionCode } from '../../../common/enums/permission.enum';
import {
  AuthenticationException,
  AuthorizationException,
} from '../../../common/exceptions/app.exception';
import type { AppRequest } from '../../../shared/types/request.types';

/**
 * Global guard enforcing @RequirePermissions(). Runs after JwtAuthGuard,
 * which loads the user's permissions from the database.
 *   - No metadata: any authenticated user may proceed.
 *   - Otherwise the user must hold EVERY listed permission. No role, not even
 *     SUPER_ADMIN, bypasses this check: access comes only from grants.
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  private readonly logger = new Logger(PermissionsGuard.name);

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<
      PermissionCode[] | undefined
    >(PERMISSIONS_KEY, [context.getHandler(), context.getClass()]);
    if (!required || required.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AppRequest>();
    const user = request.user;
    if (!user) {
      throw new AuthenticationException();
    }

    const missing = required.filter(
      (permission) => !user.permissions.includes(permission),
    );
    if (missing.length === 0) {
      return true;
    }

    this.logger.warn(
      {
        event: 'authz.denied',
        userId: user.id,
        roles: user.roles,
        missing,
        path: request.originalUrl,
      },
      'Access denied: missing permission',
    );
    throw new AuthorizationException(
      'You do not have permission to perform this action',
      ErrorCode.InsufficientPermissions,
    );
  }
}
