import { Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Transaction } from 'sequelize';

import { ErrorCode } from '../../../common/constants/error-codes';
import { AuthenticationException } from '../../../common/exceptions/app.exception';
import { TransactionManager } from '../../../database/transaction.manager';
import { AccessControlService } from '../../access-control/services/access-control.service';
import type { User } from '../../users/models/user.model';
import { UsersService } from '../../users/services/users.service';
import type { RefreshToken } from '../models/refresh-token.model';
import { RefreshTokensRepository } from '../repositories/refresh-tokens.repository';
import { AuthService } from './auth.service';
import { PasswordService } from './password.service';
import { TokenService } from './token.service';

const transaction = {} as Transaction;

/** Plain stand-in for a User model instance. */
function makeUser(overrides: { isActive?: boolean } = {}): User {
  return {
    id: 'user-1',
    email: 'devotee@example.com',
    isActive: true,
    passwordHash: 'hash',
    ...overrides,
  } as unknown as User;
}

const user = makeUser();

const issued = {
  accessToken: 'access',
  accessTokenExpiresIn: 900,
  refreshToken: 'refresh-new',
  refreshTokenExpiresAt: new Date(),
  refreshTokenId: 'rt-new',
};

const storedToken = (overrides: Partial<RefreshToken> = {}): RefreshToken =>
  ({
    id: 'rt-1',
    userId: 'user-1',
    familyId: 'fam-1',
    tokenHash: 'stored-hash',
    revokedAt: null,
    replacedByTokenId: null,
    expiresAt: new Date(Date.now() + 60_000),
    ...overrides,
  }) as RefreshToken;

describe('AuthService', () => {
  let service: AuthService;
  let users: jest.Mocked<
    Pick<
      UsersService,
      'create' | 'findByEmailWithPassword' | 'findById' | 'recordLogin'
    >
  >;
  let passwords: jest.Mocked<Pick<PasswordService, 'hash' | 'verify'>>;
  let tokens: jest.Mocked<
    Pick<TokenService, 'issueTokens' | 'verifyRefreshToken' | 'matchesHash'>
  >;
  let refreshTokens: jest.Mocked<
    Pick<
      RefreshTokensRepository,
      'findById' | 'revokeIfActive' | 'revokeFamily' | 'revokeAllForUser'
    >
  >;

  beforeEach(async () => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();

    users = {
      create: jest.fn().mockResolvedValue(user),
      findByEmailWithPassword: jest.fn().mockResolvedValue(user),
      findById: jest.fn().mockResolvedValue(user),
      recordLogin: jest.fn().mockResolvedValue(undefined),
    };
    passwords = {
      hash: jest.fn().mockResolvedValue('new-hash'),
      verify: jest.fn().mockResolvedValue(true),
    };
    tokens = {
      issueTokens: jest.fn().mockResolvedValue(issued),
      verifyRefreshToken: jest.fn().mockResolvedValue({
        sub: 'user-1',
        jti: 'rt-1',
        fam: 'fam-1',
        typ: 'refresh',
      }),
      matchesHash: jest.fn().mockReturnValue(true),
    };
    refreshTokens = {
      findById: jest.fn().mockResolvedValue(storedToken()),
      revokeIfActive: jest.fn().mockResolvedValue(true),
      revokeFamily: jest.fn().mockResolvedValue(1),
      revokeAllForUser: jest.fn().mockResolvedValue(2),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: users },
        { provide: PasswordService, useValue: passwords },
        { provide: TokenService, useValue: tokens },
        { provide: RefreshTokensRepository, useValue: refreshTokens },
        {
          provide: AccessControlService,
          useValue: {
            loadPrincipal: jest.fn().mockResolvedValue({
              id: 'user-1',
              email: 'devotee@example.com',
              isActive: true,
              roles: ['CONTENT_EDITOR'],
              permissions: ['content.read'],
            }),
          },
        },
        {
          provide: TransactionManager,
          useValue: {
            run: jest.fn((work: (t: Transaction) => Promise<unknown>) =>
              work(transaction),
            ),
          },
        },
      ],
    }).compile();

    service = moduleRef.get(AuthService);
  });

  afterEach(() => jest.restoreAllMocks());

  describe('register', () => {
    it('hashes the password and creates the user and tokens in one transaction', async () => {
      const result = await service.register({
        email: 'devotee@example.com',
        password: 'Passw0rd!',
        firstName: 'Arjun',
      });

      expect(passwords.hash).toHaveBeenCalledWith('Passw0rd!');
      expect(users.create).toHaveBeenCalledWith(
        expect.objectContaining({ passwordHash: 'new-hash' }),
        transaction,
      );
      expect(tokens.issueTokens).toHaveBeenCalledWith(
        { id: 'user-1', email: 'devotee@example.com' },
        undefined,
        transaction,
      );
      expect(result.tokens).toBe(issued);
      // Self-registered accounts hold no role and no permission.
      expect(result.access).toEqual({ roles: [], permissions: [] });
    });

    it('never stores the plain password', async () => {
      await service.register({
        email: 'a@b.co',
        password: 'Passw0rd!',
        firstName: 'A',
      });
      expect(JSON.stringify(users.create.mock.calls)).not.toContain(
        'Passw0rd!',
      );
    });
  });

  describe('login', () => {
    it('issues tokens for valid credentials and records the login', async () => {
      const result = await service.login({
        email: 'devotee@example.com',
        password: 'Passw0rd!',
      });

      expect(result.user).toBe(user);
      expect(result.access).toEqual({
        roles: ['CONTENT_EDITOR'],
        permissions: ['content.read'],
      });
      expect(users.recordLogin).toHaveBeenCalledWith('user-1');
    });

    it('rejects a wrong password with INVALID_CREDENTIALS', async () => {
      passwords.verify.mockResolvedValue(false);
      await expect(
        service.login({ email: 'devotee@example.com', password: 'x' }),
      ).rejects.toMatchObject({
        errorCode: ErrorCode.InvalidCredentials,
      });
      expect(tokens.issueTokens).not.toHaveBeenCalled();
    });

    it('still verifies a hash for unknown emails (timing safety) and gives the same error', async () => {
      users.findByEmailWithPassword.mockResolvedValue(null);

      await expect(
        service.login({ email: 'nobody@example.com', password: 'x' }),
      ).rejects.toMatchObject({
        errorCode: ErrorCode.InvalidCredentials,
      });
      expect(passwords.verify).toHaveBeenCalledWith('x', undefined);
    });

    it('rejects disabled accounts only after a correct password', async () => {
      users.findByEmailWithPassword.mockResolvedValue(
        makeUser({ isActive: false }),
      );
      await expect(
        service.login({ email: 'devotee@example.com', password: 'Passw0rd!' }),
      ).rejects.toMatchObject({
        errorCode: ErrorCode.AccountDisabled,
      });
    });
  });

  describe('refresh', () => {
    it('rotates: issues a successor in the same family and revokes the old token', async () => {
      const result = await service.refresh('refresh-old');

      expect(tokens.issueTokens).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'user-1' }),
        'fam-1',
        transaction,
      );
      expect(refreshTokens.revokeIfActive).toHaveBeenCalledWith(
        'rt-1',
        'rt-new',
        transaction,
      );
      expect(result.tokens.refreshToken).toBe('refresh-new');
    });

    it('rejects a token whose hash does not match the stored one', async () => {
      tokens.matchesHash.mockReturnValue(false);
      await expect(service.refresh('forged')).rejects.toMatchObject({
        errorCode: ErrorCode.RefreshTokenInvalid,
      });
    });

    it('rejects a token that is not in the database', async () => {
      refreshTokens.findById.mockResolvedValue(null);
      await expect(service.refresh('unknown')).rejects.toMatchObject({
        errorCode: ErrorCode.RefreshTokenInvalid,
      });
    });

    it('detects reuse of a rotated token and revokes the whole family', async () => {
      refreshTokens.findById.mockResolvedValue(
        storedToken({ revokedAt: new Date(), replacedByTokenId: 'rt-2' }),
      );

      await expect(service.refresh('refresh-old')).rejects.toMatchObject({
        errorCode: ErrorCode.RefreshTokenReused,
      });
      expect(refreshTokens.revokeFamily).toHaveBeenCalledWith('fam-1');
      expect(tokens.issueTokens).not.toHaveBeenCalled();
    });

    it('rejects a token revoked by logout without flagging reuse', async () => {
      refreshTokens.findById.mockResolvedValue(
        storedToken({ revokedAt: new Date(), replacedByTokenId: null }),
      );

      await expect(service.refresh('refresh-old')).rejects.toMatchObject({
        errorCode: ErrorCode.RefreshTokenInvalid,
      });
      expect(refreshTokens.revokeFamily).not.toHaveBeenCalled();
    });

    it('treats losing a concurrent rotation race as reuse', async () => {
      refreshTokens.revokeIfActive.mockResolvedValue(false);

      await expect(service.refresh('refresh-old')).rejects.toMatchObject({
        errorCode: ErrorCode.RefreshTokenReused,
      });
      expect(refreshTokens.revokeFamily).toHaveBeenCalledWith('fam-1');
    });

    it('revokes the family when the user was disabled', async () => {
      users.findById.mockResolvedValue(makeUser({ isActive: false }));

      await expect(service.refresh('refresh-old')).rejects.toBeInstanceOf(
        AuthenticationException,
      );
      expect(refreshTokens.revokeFamily).toHaveBeenCalledWith('fam-1');
    });
  });

  describe('logout', () => {
    it("revokes the token's family when it belongs to the user", async () => {
      await service.logout('user-1', 'refresh');
      expect(refreshTokens.revokeFamily).toHaveBeenCalledWith('fam-1');
    });

    it("ignores another user's token", async () => {
      await service.logout('someone-else', 'refresh');
      expect(refreshTokens.revokeFamily).not.toHaveBeenCalled();
    });

    it('succeeds silently for an invalid token', async () => {
      tokens.verifyRefreshToken.mockRejectedValue(
        new AuthenticationException(),
      );
      await expect(
        service.logout('user-1', 'garbage'),
      ).resolves.toBeUndefined();
    });

    it('propagates unexpected errors', async () => {
      tokens.verifyRefreshToken.mockRejectedValue(new Error('db down'));
      await expect(service.logout('user-1', 'refresh')).rejects.toThrow(
        'db down',
      );
    });
  });

  it('logoutAll revokes every token of the user', async () => {
    await service.logoutAll('user-1');
    expect(refreshTokens.revokeAllForUser).toHaveBeenCalledWith('user-1');
  });
});
