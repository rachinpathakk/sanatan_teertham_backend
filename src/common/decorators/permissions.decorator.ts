import { applyDecorators, HttpStatus, SetMetadata } from '@nestjs/common';
import { ApiBearerAuth, ApiExtension } from '@nestjs/swagger';

import { BEARER_AUTH, PERMISSIONS_KEY } from '../constants/app.constants';
import type { PermissionCode } from '../enums/permission.enum';
import { ApiErrorResponses } from './api-response.decorators';

/**
 * Requires the authenticated user to hold ALL of the given permissions
 * (through any of their roles). Enforced by the global PermissionsGuard on the
 * server; never rely on the client hiding a button.
 *
 * Method-level metadata overrides controller-level metadata. Also documents
 * the requirement, 401 and 403 in Swagger.
 */
export function RequirePermissions(
  ...permissions: PermissionCode[]
): MethodDecorator & ClassDecorator {
  return applyDecorators(
    SetMetadata(PERMISSIONS_KEY, permissions),
    ApiBearerAuth(BEARER_AUTH),
    ApiExtension('x-required-permissions', permissions),
    ApiErrorResponses(HttpStatus.UNAUTHORIZED, HttpStatus.FORBIDDEN),
  );
}
