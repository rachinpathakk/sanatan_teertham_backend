import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op, type Transaction } from 'sequelize';

import { ErrorCode } from '../../../common/constants/error-codes';
import { SystemRole } from '../../../common/enums/role.enum';
import {
  AppException,
  AuthorizationException,
  ResourceNotFoundException,
} from '../../../common/exceptions/app.exception';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { TransactionManager } from '../../../database/transaction.manager';
import { AuditService } from '../../audit/services/audit.service';
import { User } from '../../users/models/user.model';
import { Role } from '../models/role.model';
import { UserRole } from '../models/user-role.model';

/**
 * Assigns roles to users. Rules:
 *   - nobody changes their own roles (no self-escalation, no self-lock-out);
 *   - granting or revoking SUPER_ADMIN, or changing the roles of a user who is
 *     a SUPER_ADMIN, requires the actor to be a SUPER_ADMIN.
 */
@Injectable()
export class UserRolesService {
  constructor(
    @InjectModel(User) private readonly userModel: typeof User,
    @InjectModel(Role) private readonly roleModel: typeof Role,
    @InjectModel(UserRole) private readonly userRoleModel: typeof UserRole,
    private readonly transactions: TransactionManager,
    private readonly audit: AuditService,
  ) {}

  /** Role codes held by the user, sorted. */
  async getRoleCodes(
    userId: string,
    transaction?: Transaction,
  ): Promise<string[]> {
    const assignments = await this.userRoleModel.findAll({
      where: { userId },
      include: [{ model: Role, attributes: ['code'] }],
      transaction,
    });
    return assignments
      .map((assignment) => assignment.role?.code ?? '')
      .filter(Boolean)
      .sort();
  }

  /** Replaces the user's roles with `roleCodes`. */
  async setRoles(
    userId: string,
    roleCodes: string[],
    actor: AuthenticatedUser,
  ): Promise<string[]> {
    if (userId === actor.id) {
      throw new AuthorizationException(
        'You cannot change your own roles',
        ErrorCode.CannotModifyOwnAccount,
      );
    }

    return this.transactions.run(async (transaction) => {
      // Lock the user row: serialises concurrent role changes for one user.
      const user = await this.userModel.findByPk(userId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!user) {
        throw new ResourceNotFoundException(
          'User not found',
          ErrorCode.UserNotFound,
        );
      }

      const wanted = [...new Set(roleCodes)];
      const roles = wanted.length
        ? await this.roleModel.findAll({
            where: { code: { [Op.in]: wanted } },
            transaction,
          })
        : [];
      if (roles.length !== wanted.length) {
        const known = new Set(roles.map((role) => role.code));
        throw new AppException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          ErrorCode.UnknownRole,
          `Unknown role(s): ${wanted.filter((code) => !known.has(code)).join(', ')}`,
        );
      }

      const current = await this.userRoleModel.findAll({
        where: { userId },
        include: [{ model: Role, attributes: ['id', 'code'] }],
        transaction,
      });
      const currentCodes = current.map(
        (assignment) => assignment.role?.code ?? '',
      );

      const touchesSuperAdmin =
        currentCodes.includes(SystemRole.SuperAdmin) ||
        wanted.includes(SystemRole.SuperAdmin);
      if (touchesSuperAdmin && !actor.roles.includes(SystemRole.SuperAdmin)) {
        throw new AuthorizationException(
          'Only a SUPER_ADMIN can grant or revoke SUPER_ADMIN, or change the roles of a SUPER_ADMIN',
          ErrorCode.SuperAdminRequired,
        );
      }

      const removed = current.filter(
        (assignment) => !wanted.includes(assignment.role?.code ?? ''),
      );
      const added = roles.filter((role) => !currentCodes.includes(role.code));
      if (removed.length > 0) {
        await this.userRoleModel.destroy({
          where: {
            id: { [Op.in]: removed.map((assignment) => assignment.id) },
          },
          transaction,
        });
      }
      if (added.length > 0) {
        await this.userRoleModel.bulkCreate(
          added.map((role) => ({
            userId,
            roleId: role.id,
            assignedBy: actor.id,
          })),
          { transaction },
        );
      }

      const result = [...wanted].sort();
      if (removed.length > 0 || added.length > 0) {
        await this.audit.record(
          {
            action: 'user.roles_changed',
            entityType: 'User',
            entityId: userId,
            changes: { roles: { from: [...currentCodes].sort(), to: result } },
            actor,
          },
          transaction,
        );
      }
      return result;
    });
  }

  /** Assigns roles to a user created in the same transaction. */
  async assignInitialRoles(
    userId: string,
    roleCodes: string[],
    actor: AuthenticatedUser,
    transaction: Transaction,
  ): Promise<void> {
    if (roleCodes.length === 0) return;
    if (
      roleCodes.includes(SystemRole.SuperAdmin) &&
      !actor.roles.includes(SystemRole.SuperAdmin)
    ) {
      throw new AuthorizationException(
        'Only a SUPER_ADMIN can grant SUPER_ADMIN',
        ErrorCode.SuperAdminRequired,
      );
    }
    const roles = await this.roleModel.findAll({
      where: { code: { [Op.in]: roleCodes } },
      transaction,
    });
    if (roles.length !== new Set(roleCodes).size) {
      const known = new Set(roles.map((role) => role.code));
      throw new AppException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        ErrorCode.UnknownRole,
        `Unknown role(s): ${roleCodes.filter((code) => !known.has(code)).join(', ')}`,
      );
    }
    await this.userRoleModel.bulkCreate(
      roles.map((role) => ({ userId, roleId: role.id, assignedBy: actor.id })),
      { transaction },
    );
  }
}
