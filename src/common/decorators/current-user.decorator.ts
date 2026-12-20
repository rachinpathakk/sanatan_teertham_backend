import { createParamDecorator, type ExecutionContext } from '@nestjs/common';

import type { AuthenticatedUser } from '../interfaces/authenticated-user.interface';
import type { AuthenticatedRequest } from '../../shared/types/request.types';

/**
 * Injects the authenticated user (set by JwtAuthGuard), or one property of it.
 *
 *   me(@CurrentUser() user: AuthenticatedUser)
 *   me(@CurrentUser('id') userId: string)
 */
export const CurrentUser = createParamDecorator(
  (
    property: keyof AuthenticatedUser | undefined,
    context: ExecutionContext,
  ) => {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;
    return property ? user?.[property] : user;
  },
);
