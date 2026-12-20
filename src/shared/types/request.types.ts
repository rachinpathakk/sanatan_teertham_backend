import type { Request } from 'express';

import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';

/**
 * Express request as seen by this application. `id` is the correlation id set
 * by requestIdMiddleware; `user` is set by JwtAuthGuard on protected routes.
 */
export interface AppRequest extends Request {
  id: string;
  user?: AuthenticatedUser;
}

export interface AuthenticatedRequest extends AppRequest {
  user: AuthenticatedUser;
}
