import { Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { UniqueConstraintError } from 'sequelize';

import { ErrorCode } from '../../../common/constants/error-codes';
import { SystemRole } from '../../../common/enums/role.enum';
import { buildUserData } from '../../../database/factories/user.factory';
import { ListUsersQueryDto } from '../dto/request/list-users-query.dto';
import type { User } from '../models/user.model';
import { UsersRepository } from '../repositories/users.repository';
import { TransactionManager } from '../../../database/transaction.manager';
import { UserRolesService } from '../../access-control/services/user-roles.service';
import { AuditService } from '../../audit/services/audit.service';
import { PasswordService } from '../../auth/services/password.service';
import { UsersService } from './users.service';

describe('UsersService', () => {
  let service: UsersService;
  let repository: jest.Mocked<
    Pick<
      UsersRepository,
      | 'findById'
      | 'findByIdWithRoles'
      | 'findByEmail'
      | 'findByEmailWithPassword'
      | 'create'
      | 'findPage'
      | 'updateLastLogin'
    >
  >;

  beforeEach(async () => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    repository = {
      findById: jest.fn(),
      findByIdWithRoles: jest.fn(),
      findByEmail: jest.fn().mockResolvedValue(null),
      findByEmailWithPassword: jest.fn(),
      create: jest
        .fn()
        .mockImplementation(
          async (data: object) => ({ id: 'new-id', ...data }) as User,
        ),
      findPage: jest.fn(),
      updateLastLogin: jest.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: UsersRepository, useValue: repository },
        { provide: UserRolesService, useValue: {} },
        { provide: PasswordService, useValue: {} },
        { provide: TransactionManager, useValue: {} },
        { provide: AuditService, useValue: {} },
      ],
    }).compile();
    service = moduleRef.get(UsersService);
  });

  afterEach(() => jest.restoreAllMocks());

  describe('create', () => {
    it('normalises the email (roles are assigned separately)', async () => {
      const user = await service.create(
        buildUserData({ email: '  New@Example.COM ' }),
      );

      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'new@example.com' }),
        undefined,
      );
      expect(user.id).toBe('new-id');
    });

    it('rejects an email that is already registered', async () => {
      repository.findByEmail.mockResolvedValue({ id: 'existing' } as User);
      await expect(service.create(buildUserData())).rejects.toMatchObject({
        errorCode: ErrorCode.EmailAlreadyRegistered,
        status: 409,
      });
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('translates a unique-constraint race into the same conflict error', async () => {
      repository.create.mockRejectedValue(new UniqueConstraintError({}));
      await expect(service.create(buildUserData())).rejects.toMatchObject({
        errorCode: ErrorCode.EmailAlreadyRegistered,
      });
    });

    it('re-throws other database errors untouched', async () => {
      const failure = new Error('connection lost');
      repository.create.mockRejectedValue(failure);
      await expect(service.create(buildUserData())).rejects.toBe(failure);
    });
  });

  describe('getById', () => {
    it('returns the user', async () => {
      repository.findByIdWithRoles.mockResolvedValue({ id: 'u1' } as User);
      await expect(service.getById('u1')).resolves.toEqual({ id: 'u1' });
    });

    it('throws USER_NOT_FOUND (404) when missing', async () => {
      repository.findByIdWithRoles.mockResolvedValue(null);
      await expect(service.getById('missing')).rejects.toMatchObject({
        errorCode: ErrorCode.UserNotFound,
        status: 404,
      });
    });
  });

  it('looks up credentials by normalised email', async () => {
    await service.findByEmailWithPassword(' Devotee@Example.com');
    expect(repository.findByEmailWithPassword).toHaveBeenCalledWith(
      'devotee@example.com',
    );
  });

  it('lists users as a paginated result', async () => {
    repository.findPage.mockResolvedValue({
      rows: [{ id: 'a' } as User],
      count: 41,
    });

    const query = Object.assign(new ListUsersQueryDto(), {
      page: 2,
      limit: 20,
      sortOrder: 'ASC',
      role: SystemRole.Admin,
    });
    const page = await service.list(query);

    expect(repository.findPage).toHaveBeenCalledWith({
      offset: 20,
      limit: 20,
      sortOrder: 'ASC',
      roleCode: SystemRole.Admin,
      isActive: undefined,
      search: undefined,
    });
    expect(page.pagination).toMatchObject({
      page: 2,
      totalItems: 41,
      totalPages: 3,
    });
  });
});
