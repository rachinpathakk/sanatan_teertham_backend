import { Test } from '@nestjs/testing';

import { SystemRole } from '../../../common/enums/role.enum';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { PaginatedResult } from '../../../common/utils/pagination.util';
import { ListUsersQueryDto } from '../dto/request/list-users-query.dto';
import { UserResponseDto } from '../dto/response/user-response.dto';
import type { User } from '../models/user.model';
import { UsersService } from '../services/users.service';
import { UsersController } from './users.controller';

const principal: AuthenticatedUser = {
  id: 'user-1',
  email: 'devotee@example.com',
  roles: [SystemRole.Accountant],
  permissions: ['finance.read'],
};

const userModel = {
  id: 'user-1',
  email: 'devotee@example.com',
  firstName: 'Arjun',
  lastName: undefined,
  roles: [{ code: SystemRole.Accountant }],
  isActive: true,
  lastLoginAt: null,
  createdAt: new Date('2026-01-01'),
  updatedAt: new Date('2026-01-02'),
  passwordHash: 'secret-hash',
} as unknown as User;

describe('UsersController', () => {
  let controller: UsersController;
  const usersService = {
    getById: jest.fn().mockResolvedValue(userModel),
    list: jest
      .fn()
      .mockResolvedValue(PaginatedResult.of([userModel], 1, 1, 20)),
  };

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [{ provide: UsersService, useValue: usersService }],
    }).compile();
    controller = moduleRef.get(UsersController);
  });

  it("me returns the current user's profile with the principal's roles and permissions", async () => {
    const result = await controller.me(principal);

    expect(usersService.getById).toHaveBeenCalledWith('user-1');
    expect(result).toBeInstanceOf(UserResponseDto);
    expect(result).not.toHaveProperty('passwordHash');
    expect(result.lastName).toBeNull();
    expect(result).toMatchObject({
      roles: [SystemRole.Accountant],
      permissions: ['finance.read'],
    });
  });

  it('list maps every item to the public DTO and keeps pagination', async () => {
    const result = await controller.list(new ListUsersQueryDto());

    expect(result).toBeInstanceOf(PaginatedResult);
    expect(result.items[0]).toBeInstanceOf(UserResponseDto);
    expect(JSON.stringify(result)).not.toContain('secret-hash');
    expect(result.pagination.totalItems).toBe(1);
  });

  it('getById returns the requested user', async () => {
    await controller.getById('user-1');
    expect(usersService.getById).toHaveBeenCalledWith('user-1');
  });
});
