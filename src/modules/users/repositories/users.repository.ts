import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op, type Transaction, type WhereOptions } from 'sequelize';

import { andWhere, searchWhere } from '../../../common/utils/query.util';
import { Role } from '../../access-control/models/role.model';
import type {
  CreateUserData,
  FindUsersPageOptions,
} from '../interfaces/user.interfaces';
import { User, UserScope } from '../models/user.model';

/** Columns returned by list endpoints: select only what is needed. */
const LIST_ATTRIBUTES = [
  'id',
  'email',
  'firstName',
  'lastName',
  'isActive',
  'lastLoginAt',
  'createdAt',
  'updatedAt',
] as const;

/** The user's roles (code and name only), without join-table columns. */
const ROLES_INCLUDE = {
  model: Role,
  attributes: ['id', 'code', 'name'],
  through: { attributes: [] },
};

/**
 * All `users` table access goes through here. No business rules: those live
 * in UsersService. Every method accepts an optional transaction so services can
 * compose repository calls atomically via TransactionManager.
 */
@Injectable()
export class UsersRepository {
  constructor(@InjectModel(User) private readonly userModel: typeof User) {}

  findById(id: string, transaction?: Transaction): Promise<User | null> {
    return this.userModel.findByPk(id, { transaction });
  }

  /** The user with their roles. */
  findByIdWithRoles(
    id: string,
    transaction?: Transaction,
  ): Promise<User | null> {
    return this.userModel.findByPk(id, {
      include: [ROLES_INCLUDE],
      transaction,
    });
  }

  findByIdForUpdate(
    id: string,
    transaction: Transaction,
  ): Promise<User | null> {
    return this.userModel.findByPk(id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
  }

  findByEmail(email: string, transaction?: Transaction): Promise<User | null> {
    return this.userModel.findOne({ where: { email }, transaction });
  }

  /** Includes `passwordHash`. Use only for credential checks. */
  findByEmailWithPassword(email: string): Promise<User | null> {
    return this.userModel
      .scope(UserScope.WithPassword)
      .findOne({ where: { email } });
  }

  create(data: CreateUserData, transaction?: Transaction): Promise<User> {
    return this.userModel.create(data, { transaction });
  }

  async findPage(
    options: FindUsersPageOptions,
  ): Promise<{ rows: User[]; count: number }> {
    const where: WhereOptions<User> = {};
    if (options.isActive !== undefined) where.isActive = options.isActive;
    if (options.roleCode) {
      // Filter through a sub-query so every role of a matching user is still
      // returned by the include below.
      const sequelize = this.userModel.sequelize!;
      where.id = {
        [Op.in]: sequelize.literal(
          `(SELECT ur.user_id FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE r.code = ${sequelize.escape(options.roleCode)})`,
        ),
      };
    }

    return this.userModel.findAndCountAll({
      where: andWhere<User>(
        where,
        searchWhere<User>(['email', 'firstName', 'lastName'], options.search),
      ),
      attributes: [...LIST_ATTRIBUTES],
      include: [ROLES_INCLUDE],
      distinct: true,
      offset: options.offset,
      limit: options.limit,
      // Secondary key keeps ordering stable across pages.
      order: [
        ['createdAt', options.sortOrder],
        ['id', options.sortOrder],
      ],
    });
  }

  async updateLastLogin(
    id: string,
    at: Date,
    transaction?: Transaction,
  ): Promise<void> {
    await this.userModel.update(
      { lastLoginAt: at },
      { where: { id }, transaction },
    );
  }
}
