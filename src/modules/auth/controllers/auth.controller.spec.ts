import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { SystemRole } from '../../../common/enums/role.enum';
import { appConfig } from '../../../config/app.config';
import type { User } from '../../users/models/user.model';
import { AuthService, type AuthResult } from '../services/auth.service';
import { AuthController } from './auth.controller';

const result: AuthResult = {
  user: {
    id: 'user-1',
    email: 'devotee@example.com',
    firstName: 'Arjun',
    lastName: null,
    isActive: true,
    lastLoginAt: null,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    passwordHash: 'must-never-be-returned',
  } as unknown as User,
  tokens: {
    accessToken: 'access',
    accessTokenExpiresIn: 900,
    refreshToken: 'refresh',
    refreshTokenExpiresAt: new Date('2026-01-08'),
  },
  access: { roles: [SystemRole.ContentEditor], permissions: ['content.read'] },
};

describe('AuthController', () => {
  let controller: AuthController;
  const app = { publicRegistrationEnabled: true };
  const authService = {
    register: jest.fn().mockResolvedValue(result),
    login: jest.fn().mockResolvedValue(result),
    refresh: jest.fn().mockResolvedValue(result),
    logout: jest.fn().mockResolvedValue(undefined),
    logoutAll: jest.fn().mockResolvedValue(undefined),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    app.publicRegistrationEnabled = true;
    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: authService },
        { provide: appConfig.KEY, useValue: app },
      ],
    }).compile();
    controller = moduleRef.get(AuthController);
  });

  it('register answers 404 and creates nothing when public registration is disabled', async () => {
    app.publicRegistrationEnabled = false;

    await expect(
      controller.register({
        email: 'someone@example.com',
        password: 'Passw0rd!',
        firstName: 'Some',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(authService.register).not.toHaveBeenCalled();
  });

  it('login returns the public user and Bearer tokens (never the hash)', async () => {
    const response = await controller.login({
      email: 'devotee@example.com',
      password: 'Passw0rd!',
    });

    expect(response.tokens).toEqual({
      tokenType: 'Bearer',
      accessToken: 'access',
      accessTokenExpiresIn: 900,
      refreshToken: 'refresh',
      refreshTokenExpiresAt: result.tokens.refreshTokenExpiresAt,
    });
    expect(response.user.email).toBe('devotee@example.com');
    expect(response.user).toMatchObject({
      roles: [SystemRole.ContentEditor],
      permissions: ['content.read'],
    });
    expect(JSON.stringify(response)).not.toContain('must-never-be-returned');
  });

  it('register delegates to the service', async () => {
    const dto = { email: 'a@b.co', password: 'Passw0rd!', firstName: 'A' };
    await controller.register(dto);
    expect(authService.register).toHaveBeenCalledWith(dto);
  });

  it('refresh passes only the token', async () => {
    await controller.refresh({ refreshToken: 'rt' });
    expect(authService.refresh).toHaveBeenCalledWith('rt');
  });

  it('logout and logout-all act for the current user and return null data', async () => {
    await expect(
      controller.logout('user-1', { refreshToken: 'rt' }),
    ).resolves.toBeNull();
    expect(authService.logout).toHaveBeenCalledWith('user-1', 'rt');

    await expect(controller.logoutAll('user-1')).resolves.toBeNull();
    expect(authService.logoutAll).toHaveBeenCalledWith('user-1');
  });
});
