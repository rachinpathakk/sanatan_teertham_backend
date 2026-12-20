import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/sequelize';
import { QueryTypes } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';

export interface Principal {
  id: string;
  email: string;
  isActive: boolean;
  /** Role codes, sorted. */
  roles: string[];
  /** Permission codes granted through any role, sorted and unique. */
  permissions: string[];
}

interface PrincipalRow {
  id: string;
  email: string;
  is_active: boolean;
  roles: string[] | null;
  permissions: string[] | null;
}

/**
 * Resolves who a user is and what they may do, from the CURRENT database
 * state, in one indexed query. JwtAuthGuard calls it on every authenticated
 * request, so deactivations and role changes apply immediately rather than
 * when an access token expires.
 */
@Injectable()
export class AccessControlService {
  constructor(@InjectConnection() private readonly sequelize: Sequelize) {}

  async loadPrincipal(userId: string): Promise<Principal | null> {
    const rows = await this.sequelize.query<PrincipalRow>(
      `SELECT u.id, u.email, u.is_active,
              array_agg(DISTINCT r.code ORDER BY r.code) FILTER (WHERE r.code IS NOT NULL) AS roles,
              array_agg(DISTINCT p.code ORDER BY p.code) FILTER (WHERE p.code IS NOT NULL) AS permissions
         FROM users u
         LEFT JOIN user_roles ur ON ur.user_id = u.id
         LEFT JOIN roles r ON r.id = ur.role_id
         LEFT JOIN role_permissions rp ON rp.role_id = r.id
         LEFT JOIN permissions p ON p.id = rp.permission_id
        WHERE u.id = :userId
        GROUP BY u.id`,
      { replacements: { userId }, type: QueryTypes.SELECT },
    );
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      email: row.email,
      isActive: row.is_active,
      roles: row.roles ?? [],
      permissions: row.permissions ?? [],
    };
  }
}
