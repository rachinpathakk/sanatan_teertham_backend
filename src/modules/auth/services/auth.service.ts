import { Injectable, Logger } from '@nestjs/common';

import { ErrorCode } from '../../../common/constants/error-codes';
import { AuthenticationException } from '../../../common/exceptions/app.exception';
import { TransactionManager } from '../../../database/transaction.manager';
import { AccessControlService } from '../../access-control/services/access-control.service';
import type { User } from '../../users/models/user.model';
import { UsersService } from '../../users/services/users.service';
import type { LoginDto } from '../dto/request/login.dto';
import type { RegisterDto } from '../dto/request/register.dto';
import type {
  IssuedTokens,
  TokenSubject,
} from '../interfaces/jwt-payload.interface';
import { RefreshTokensRepository } from '../repositories/refresh-tokens.repository';
import { PasswordService } from './password.service';
import { TokenService } from './token.service';

export interface AuthResult {
  user: User;
  tokens: IssuedTokens;
  /** Current role and permission codes, for the client's UI only. */
  access: { roles: string[]; permissions: string[] };
}

const NO_ACCESS = { roles: [], permissions: [] };

/** Thrown inside the rotation transaction; handled after rollback. */
class RefreshTokenReuseDetected extends Error {
  constructor(readonly familyId: string) {
    super('Refresh token reuse detected');
  }
}

function toIdentity(user: User): TokenSubject {
  return { id: user.id, email: user.email };
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly passwordService: PasswordService,
    private readonly tokenService: TokenService,
    private readonly refreshTokensRepository: RefreshTokensRepository,
    private readonly transactions: TransactionManager,
    private readonly accessControl: AccessControlService,
  ) {}

  /**
   * Creates the account and its first refresh token atomically: if issuing
   * tokens fails, the user row is rolled back too. Self-registered accounts
   * hold no role and therefore no administrative permission; roles are granted
   * by administrators (PUT /users/:id/roles).
   */
  async register(dto: RegisterDto): Promise<AuthResult> {
    const passwordHash = await this.passwordService.hash(dto.password);

    const result = await this.transactions.run(async (transaction) => {
      const user = await this.usersService.create(
        {
          email: dto.email,
          passwordHash,
          firstName: dto.firstName,
          lastName: dto.lastName ?? null,
        },
        transaction,
      );
      const tokens = await this.tokenService.issueTokens(
        toIdentity(user),
        undefined,
        transaction,
      );
      return { user, tokens, access: NO_ACCESS };
    });

    this.logger.log(
      { event: 'auth.register', userId: result.user.id },
      'User registered',
    );
    return result;
  }

  async login(dto: LoginDto): Promise<AuthResult> {
    const user = await this.usersService.findByEmailWithPassword(dto.email);
    // Always run a hash verification, even for unknown emails (timing safety).
    const passwordValid = await this.passwordService.verify(
      dto.password,
      user?.passwordHash,
    );

    if (!user || !passwordValid) {
      this.logger.warn(
        {
          event: 'auth.login.failed',
          reason: user ? 'bad_password' : 'unknown_email',
        },
        'Login failed',
      );
      throw new AuthenticationException(
        'Invalid email or password',
        ErrorCode.InvalidCredentials,
      );
    }

    // Checked only after the password, so account status is not disclosed
    // to someone who does not know the password.
    if (!user.isActive) {
      this.logger.warn(
        { event: 'auth.login.disabled', userId: user.id },
        'Login to disabled account',
      );
      throw new AuthenticationException(
        'This account has been disabled',
        ErrorCode.AccountDisabled,
      );
    }

    const tokens = await this.tokenService.issueTokens(toIdentity(user));
    await this.usersService.recordLogin(user.id);

    this.logger.log(
      { event: 'auth.login.success', userId: user.id },
      'User logged in',
    );
    return { user, tokens, access: await this.currentAccess(user.id) };
  }

  /**
   * Refresh-token rotation with reuse detection:
   *   1. verify the JWT signature/expiry and look up its stored hash;
   *   2. atomically revoke it (only one concurrent request can win);
   *   3. issue a successor in the same family.
   * Presenting an already-revoked token means it was stolen or replayed, so
   * the whole family (every device session from that login) is revoked.
   */
  async refresh(refreshToken: string): Promise<AuthResult> {
    const payload = await this.tokenService.verifyRefreshToken(refreshToken);
    const record = await this.refreshTokensRepository.findById(payload.jti);

    if (
      !record ||
      record.userId !== payload.sub ||
      record.familyId !== payload.fam ||
      !this.tokenService.matchesHash(refreshToken, record.tokenHash)
    ) {
      throw this.invalidRefreshToken();
    }

    if (record.revokedAt) {
      // Rotated (has a successor) and presented again = replay of a spent
      // token. Revoked without a successor = ended by logout; just reject.
      if (record.replacedByTokenId) {
        await this.handleReuse(record.familyId, record.userId);
      }
      throw this.invalidRefreshToken();
    }

    const user = await this.usersService.findById(record.userId);
    if (!user || !user.isActive) {
      await this.refreshTokensRepository.revokeFamily(record.familyId);
      throw this.invalidRefreshToken();
    }

    try {
      const tokens = await this.transactions.run(async (transaction) => {
        // Issue the successor first, then claim the old token pointing at it.
        // If the claim fails, the transaction rolls the successor back.
        const issued = await this.tokenService.issueTokens(
          toIdentity(user),
          record.familyId,
          transaction,
        );
        const claimed = await this.refreshTokensRepository.revokeIfActive(
          record.id,
          issued.refreshTokenId,
          transaction,
        );
        if (!claimed) {
          throw new RefreshTokenReuseDetected(record.familyId);
        }
        return issued;
      });

      this.logger.log(
        { event: 'auth.refresh', userId: user.id },
        'Tokens refreshed',
      );
      return { user, tokens, access: await this.currentAccess(user.id) };
    } catch (error) {
      if (error instanceof RefreshTokenReuseDetected) {
        // Lost a race with another refresh of the same token, or the token
        // expired in between. Revocation happens outside the rolled-back
        // transaction so it sticks.
        await this.handleReuse(error.familyId, record.userId);
      }
      throw error;
    }
  }

  /**
   * Revokes the session (token family) of the given refresh token. Idempotent:
   * an invalid, foreign or already-revoked token still results in success, so
   * the endpoint reveals nothing about tokens. Access tokens stay valid until
   * they expire (keep JWT_ACCESS_EXPIRATION short).
   */
  async logout(userId: string, refreshToken: string): Promise<void> {
    try {
      const payload = await this.tokenService.verifyRefreshToken(refreshToken);
      if (payload.sub === userId) {
        await this.refreshTokensRepository.revokeFamily(payload.fam);
      }
    } catch (error) {
      if (!(error instanceof AuthenticationException)) throw error;
    }
    this.logger.log({ event: 'auth.logout', userId }, 'User logged out');
  }

  /** Signs the user out of every device. */
  async logoutAll(userId: string): Promise<void> {
    const revoked = await this.refreshTokensRepository.revokeAllForUser(userId);
    this.logger.log(
      { event: 'auth.logout_all', userId, revoked },
      'User logged out of all sessions',
    );
  }

  private async handleReuse(familyId: string, userId: string): Promise<never> {
    await this.refreshTokensRepository.revokeFamily(familyId);
    this.logger.warn(
      { event: 'auth.refresh.reuse_detected', userId, familyId },
      'Refresh token reuse detected; session revoked',
    );
    throw new AuthenticationException(
      'Refresh token has already been used; please log in again',
      ErrorCode.RefreshTokenReused,
    );
  }

  private async currentAccess(userId: string): Promise<AuthResult['access']> {
    const principal = await this.accessControl.loadPrincipal(userId);
    return principal
      ? { roles: principal.roles, permissions: principal.permissions }
      : NO_ACCESS;
  }

  private invalidRefreshToken(): AuthenticationException {
    return new AuthenticationException(
      'Invalid refresh token',
      ErrorCode.RefreshTokenInvalid,
    );
  }
}
