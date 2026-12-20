import {
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { IS_PUBLIC_KEY } from '../../../common/constants/app.constants';
import { ErrorCode } from '../../../common/constants/error-codes';
import { RequestContext } from '../../../common/context/request-context';
import { AuthenticationException } from '../../../common/exceptions/app.exception';
import type { AppRequest } from '../../../shared/types/request.types';
import { AccessControlService } from '../../access-control/services/access-control.service';
import { TokenService } from '../services/token.service';

export function extractBearerToken(
  header: string | undefined,
): string | undefined {
  if (!header) return undefined;
  const [scheme, token] = header.split(' ');
  return scheme?.toLowerCase() === 'bearer' && token ? token : undefined;
}

/**
 * Global guard: every route requires a valid access token unless marked
 * @Public().
 *
 *   1. The token is verified statelessly (signature, expiry, issuer, audience).
 *   2. The user's CURRENT status, roles and permissions are loaded from the
 *      database in one query. A deleted or disabled account is rejected even
 *      while its token is still unexpired, and role changes apply immediately.
 *
 * On success `request.user` holds the principal used by RolesGuard and
 * PermissionsGuard, and the request context records the user for auditing.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokenService: TokenService,
    private readonly accessControl: AccessControlService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AppRequest>();
    const token = extractBearerToken(request.headers.authorization);
    if (!token) {
      throw new AuthenticationException(
        'Authentication token is missing',
        ErrorCode.TokenMissing,
      );
    }

    const subject = await this.tokenService.verifyAccessToken(token);
    const principal = await this.accessControl.loadPrincipal(subject.id);
    if (!principal) {
      throw new AuthenticationException(
        'Invalid access token',
        ErrorCode.TokenInvalid,
      );
    }
    if (!principal.isActive) {
      throw new AuthenticationException(
        'This account has been disabled',
        ErrorCode.AccountDisabled,
      );
    }

    request.user = {
      id: principal.id,
      email: principal.email,
      roles: principal.roles,
      permissions: principal.permissions,
    };
    RequestContext.setUser(request.user);
    return true;
  }
}
