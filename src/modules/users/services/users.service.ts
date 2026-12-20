import { Injectable, Logger } from '@nestjs/common';
import { UniqueConstraintError, type Transaction } from 'sequelize';

import { ErrorCode } from '../../../common/constants/error-codes';
import { PermissionCode } from '../../../common/enums/permission.enum';
import { SystemRole } from '../../../common/enums/role.enum';
import {
  AuthorizationException,
  ResourceConflictException,
  ResourceNotFoundException,
} from '../../../common/exceptions/app.exception';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { PaginatedResult } from '../../../common/utils/pagination.util';
import { normalizeEmail } from '../../../common/utils/string.util';
import { TransactionManager } from '../../../database/transaction.manager';
import { UserRolesService } from '../../access-control/services/user-roles.service';
import { AuditService } from '../../audit/services/audit.service';
import { PasswordService } from '../../auth/services/password.service';
import type { CreateUserDto } from '../dto/request/create-user.dto';
import type { ListUsersQueryDto } from '../dto/request/list-users-query.dto';
import type { CreateUserData } from '../interfaces/user.interfaces';
import type { User } from '../models/user.model';
import { UsersRepository } from '../repositories/users.repository';

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly userRoles: UserRolesService,
    private readonly passwordService: PasswordService,
    private readonly transactions: TransactionManager,
    private readonly audit: AuditService,
  ) {}

  /**
   * Creates a user. The pre-check gives a friendly error in the common case;
   * the unique index is what actually guarantees uniqueness under concurrent
   * registrations, so its violation is translated to the same error.
   */
  async create(data: CreateUserData, transaction?: Transaction): Promise<User> {
    const email = normalizeEmail(data.email);

    if (await this.usersRepository.findByEmail(email, transaction)) {
      throw this.emailTakenError();
    }

    try {
      const user = await this.usersRepository.create(
        { ...data, email },
        transaction,
      );
      this.logger.log({ userId: user.id }, 'User created');
      return user;
    } catch (error) {
      if (error instanceof UniqueConstraintError) {
        throw this.emailTakenError();
      }
      throw error;
    }
  }

  /**
   * An administrator creates a staff account. Roles may be given only by an
   * actor who also holds `users.assign_roles` (SUPER_ADMIN for SUPER_ADMIN).
   */
  async createStaff(
    dto: CreateUserDto,
    actor: AuthenticatedUser,
  ): Promise<User> {
    const roleCodes = dto.roles ?? [];
    if (
      roleCodes.length > 0 &&
      !actor.permissions.includes(PermissionCode.UsersAssignRoles)
    ) {
      throw new AuthorizationException(
        'Assigning roles requires the users.assign_roles permission',
        ErrorCode.InsufficientPermissions,
      );
    }

    const passwordHash = await this.passwordService.hash(dto.password);
    const id = await this.transactions.run(async (transaction) => {
      const user = await this.create(
        {
          email: dto.email,
          passwordHash,
          firstName: dto.firstName,
          lastName: dto.lastName ?? null,
        },
        transaction,
      );
      await this.userRoles.assignInitialRoles(
        user.id,
        roleCodes,
        actor,
        transaction,
      );
      await this.audit.record(
        {
          action: 'user.created',
          entityType: 'User',
          entityId: user.id,
          changes: { roles: [...roleCodes].sort() },
          actor,
        },
        transaction,
      );
      return user.id;
    });
    return this.getById(id);
  }

  /** Activates or deactivates an account. Deactivation takes effect on the next request. */
  async setActive(
    id: string,
    isActive: boolean,
    actor: AuthenticatedUser,
  ): Promise<User> {
    if (id === actor.id) {
      throw new AuthorizationException(
        'You cannot change the status of your own account',
        ErrorCode.CannotModifyOwnAccount,
      );
    }
    await this.transactions.run(async (transaction) => {
      const user = await this.usersRepository.findByIdForUpdate(
        id,
        transaction,
      );
      if (!user) throw this.notFound();
      if (user.isActive === isActive) return;

      const roles = await this.userRoles.getRoleCodes(id, transaction);
      if (
        roles.includes(SystemRole.SuperAdmin) &&
        !actor.roles.includes(SystemRole.SuperAdmin)
      ) {
        throw new AuthorizationException(
          'Only a SUPER_ADMIN can change the status of a SUPER_ADMIN account',
          ErrorCode.SuperAdminRequired,
        );
      }
      user.isActive = isActive;
      await user.save({ transaction });
      await this.audit.record(
        {
          action: isActive ? 'user.activated' : 'user.deactivated',
          entityType: 'User',
          entityId: id,
          changes: { isActive: { from: !isActive, to: isActive } },
          actor,
        },
        transaction,
      );
    });
    return this.getById(id);
  }

  async setRoles(
    id: string,
    roleCodes: string[],
    actor: AuthenticatedUser,
  ): Promise<User> {
    await this.userRoles.setRoles(id, roleCodes, actor);
    return this.getById(id);
  }

  /** The user with their roles. */
  async getById(id: string, transaction?: Transaction): Promise<User> {
    const user = await this.usersRepository.findByIdWithRoles(id, transaction);
    if (!user) {
      throw this.notFound();
    }
    return user;
  }

  findById(id: string, transaction?: Transaction): Promise<User | null> {
    return this.usersRepository.findById(id, transaction);
  }

  /** Includes the password hash. For AuthService only. */
  findByEmailWithPassword(email: string): Promise<User | null> {
    return this.usersRepository.findByEmailWithPassword(normalizeEmail(email));
  }

  async list(query: ListUsersQueryDto): Promise<PaginatedResult<User>> {
    const { rows, count } = await this.usersRepository.findPage({
      offset: query.offset,
      limit: query.limit,
      sortOrder: query.sortOrder,
      roleCode: query.role,
      isActive: query.isActive,
      search: query.search,
    });
    return PaginatedResult.of(rows, count, query.page, query.limit);
  }

  recordLogin(id: string, transaction?: Transaction): Promise<void> {
    return this.usersRepository.updateLastLogin(id, new Date(), transaction);
  }

  private notFound(): ResourceNotFoundException {
    return new ResourceNotFoundException(
      'User not found',
      ErrorCode.UserNotFound,
    );
  }

  private emailTakenError(): ResourceConflictException {
    return new ResourceConflictException(
      'An account with this email already exists',
      ErrorCode.EmailAlreadyRegistered,
    );
  }
}
