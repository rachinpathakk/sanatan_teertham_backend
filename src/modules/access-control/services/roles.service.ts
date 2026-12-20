import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op, UniqueConstraintError, type Transaction } from 'sequelize';

import { ErrorCode } from '../../../common/constants/error-codes';
import { SystemRole } from '../../../common/enums/role.enum';
import {
  AppException,
  AuthorizationException,
  ResourceConflictException,
  ResourceNotFoundException,
} from '../../../common/exceptions/app.exception';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { diffFields, pickDefined } from '../../../common/utils/object.util';
import { TransactionManager } from '../../../database/transaction.manager';
import { AuditService } from '../../audit/services/audit.service';
import { SUPER_ADMIN_LOCKED_PERMISSIONS } from '../access-control.constants';
import type { CreateRoleDto, UpdateRoleDto } from '../dto/request/role.dto';
import { Permission } from '../models/permission.model';
import { Role } from '../models/role.model';
import { RolePermission } from '../models/role-permission.model';
import { UserRole } from '../models/user-role.model';

const ENTITY = 'Role';

/**
 * Roles and their permission grants. The permission catalogue itself is fixed
 * in code (PermissionCode) and seeded; only its assignment to roles changes.
 *
 * Rules:
 *   - role codes never change; system roles cannot be deleted;
 *   - a role cannot be deleted while assigned to a user;
 *   - only a SUPER_ADMIN may change the SUPER_ADMIN role, and that role always
 *     keeps user and role administration (no lock-out).
 */
@Injectable()
export class RolesService {
  constructor(
    @InjectModel(Role) private readonly roleModel: typeof Role,
    @InjectModel(Permission)
    private readonly permissionModel: typeof Permission,
    @InjectModel(RolePermission)
    private readonly rolePermissionModel: typeof RolePermission,
    @InjectModel(UserRole) private readonly userRoleModel: typeof UserRole,
    private readonly transactions: TransactionManager,
    private readonly audit: AuditService,
  ) {}

  listPermissions(): Promise<Permission[]> {
    return this.permissionModel.findAll({ order: [['code', 'ASC']] });
  }

  list(): Promise<Role[]> {
    return this.roleModel.findAll({
      include: [
        {
          model: Permission,
          attributes: ['id', 'code'],
          through: { attributes: [] },
        },
      ],
      order: [['code', 'ASC']],
    });
  }

  async getById(id: string, transaction?: Transaction): Promise<Role> {
    const role = await this.roleModel.findByPk(id, {
      include: [
        {
          model: Permission,
          attributes: ['id', 'code'],
          through: { attributes: [] },
        },
      ],
      transaction,
    });
    if (!role) {
      throw new ResourceNotFoundException('Role not found', ErrorCode.NotFound);
    }
    return role;
  }

  async create(dto: CreateRoleDto, actor: AuthenticatedUser): Promise<Role> {
    try {
      const id = await this.transactions.run(async (transaction) => {
        const permissions = await this.resolvePermissions(
          dto.permissions,
          transaction,
        );
        const role = await this.roleModel.create(
          {
            code: dto.code,
            name: dto.name,
            description: dto.description ?? null,
            isSystem: false,
          },
          { transaction },
        );
        await this.rolePermissionModel.bulkCreate(
          permissions.map((permission) => ({
            roleId: role.id,
            permissionId: permission.id,
          })),
          { transaction },
        );
        await this.audit.record(
          {
            action: 'role.created',
            entityType: ENTITY,
            entityId: role.id,
            changes: {
              code: role.code,
              name: role.name,
              permissions: dto.permissions,
            },
            actor,
          },
          transaction,
        );
        return role.id;
      });
      return this.getById(id);
    } catch (error) {
      if (error instanceof UniqueConstraintError) {
        throw new ResourceConflictException(
          `A role with code ${dto.code} already exists`,
          ErrorCode.CodeAlreadyExists,
        );
      }
      throw error;
    }
  }

  async update(
    id: string,
    dto: UpdateRoleDto,
    actor: AuthenticatedUser,
  ): Promise<Role> {
    await this.transactions.run(async (transaction) => {
      const role = await this.lockRole(id, transaction);
      this.assertMayChange(role, actor);
      const changes = pickDefined({
        name: dto.name,
        description: dto.description,
      });
      const diff = diffFields(role.get({ plain: true }), changes);
      if (Object.keys(diff).length === 0) return;
      role.set(changes);
      await role.save({ transaction });
      await this.audit.record(
        {
          action: 'role.updated',
          entityType: ENTITY,
          entityId: role.id,
          changes: diff,
          actor,
        },
        transaction,
      );
    });
    return this.getById(id);
  }

  /** Replaces the role's permission set. */
  async setPermissions(
    id: string,
    codes: string[],
    actor: AuthenticatedUser,
  ): Promise<Role> {
    await this.transactions.run(async (transaction) => {
      const role = await this.lockRole(id, transaction);
      this.assertMayChange(role, actor);

      if (role.code === SystemRole.SuperAdmin) {
        const missing = SUPER_ADMIN_LOCKED_PERMISSIONS.filter(
          (code) => !codes.includes(code),
        );
        if (missing.length > 0) {
          throw new AppException(
            HttpStatus.UNPROCESSABLE_ENTITY,
            ErrorCode.BusinessRuleViolation,
            `The SUPER_ADMIN role must keep: ${missing.join(', ')}`,
          );
        }
      }

      const permissions = await this.resolvePermissions(codes, transaction);
      const current = await this.rolePermissionModel.findAll({
        where: { roleId: role.id },
        include: [{ model: Permission, attributes: ['code'] }],
        transaction,
      });
      const currentCodes = new Set(
        current.map((grant) => grant.permission?.code ?? ''),
      );
      const wanted = new Set(codes);

      const removed = current.filter(
        (grant) => !wanted.has(grant.permission?.code ?? ''),
      );
      const added = permissions.filter(
        (permission) => !currentCodes.has(permission.code),
      );
      if (removed.length === 0 && added.length === 0) return;

      if (removed.length > 0) {
        await this.rolePermissionModel.destroy({
          where: { id: { [Op.in]: removed.map((grant) => grant.id) } },
          transaction,
        });
      }
      if (added.length > 0) {
        await this.rolePermissionModel.bulkCreate(
          added.map((permission) => ({
            roleId: role.id,
            permissionId: permission.id,
          })),
          { transaction },
        );
      }
      role.changed('updatedAt', true);
      await role.save({ transaction });

      await this.audit.record(
        {
          action: 'role.permissions_changed',
          entityType: ENTITY,
          entityId: role.id,
          changes: {
            granted: added
              .map((permission) => permission.code)
              .sort((a, b) => a.localeCompare(b)),
            revoked: removed
              .map((grant) => grant.permission?.code ?? grant.permissionId)
              .sort((a, b) => a.localeCompare(b)),
          },
          metadata: { roleCode: role.code },
          actor,
        },
        transaction,
      );
    });
    return this.getById(id);
  }

  async delete(id: string, actor: AuthenticatedUser): Promise<void> {
    await this.transactions.run(async (transaction) => {
      const role = await this.lockRole(id, transaction);
      if (role.isSystem) {
        throw new AppException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          ErrorCode.SystemRoleProtected,
          'System roles cannot be deleted',
        );
      }
      const assigned = await this.userRoleModel.count({
        where: { roleId: role.id },
        transaction,
      });
      if (assigned > 0) {
        throw new ResourceConflictException(
          `The role is assigned to ${assigned} user(s); remove it from them first`,
          ErrorCode.RoleInUse,
        );
      }
      await role.destroy({ transaction });
      await this.audit.record(
        {
          action: 'role.deleted',
          entityType: ENTITY,
          entityId: role.id,
          changes: { code: role.code },
          actor,
        },
        transaction,
      );
    });
  }

  private async lockRole(id: string, transaction: Transaction): Promise<Role> {
    const role = await this.roleModel.findByPk(id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!role) {
      throw new ResourceNotFoundException('Role not found', ErrorCode.NotFound);
    }
    return role;
  }

  private assertMayChange(role: Role, actor: AuthenticatedUser): void {
    if (
      role.code === SystemRole.SuperAdmin &&
      !actor.roles.includes(SystemRole.SuperAdmin)
    ) {
      throw new AuthorizationException(
        'Only a SUPER_ADMIN can change the SUPER_ADMIN role',
        ErrorCode.SuperAdminRequired,
      );
    }
  }

  private async resolvePermissions(
    codes: string[],
    transaction: Transaction,
  ): Promise<Permission[]> {
    if (codes.length === 0) return [];
    const permissions = await this.permissionModel.findAll({
      where: { code: { [Op.in]: codes } },
      transaction,
    });
    if (permissions.length !== new Set(codes).size) {
      const known = new Set(permissions.map((permission) => permission.code));
      const unknown = codes.filter((code) => !known.has(code));
      throw new AppException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        ErrorCode.UnknownPermission,
        `Unknown permission(s): ${unknown.join(', ')}. Run the RBAC seeder if the catalogue is missing.`,
      );
    }
    return permissions;
  }
}
