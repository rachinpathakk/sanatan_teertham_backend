import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Transaction } from 'sequelize';

import { ErrorCode } from '../../../common/constants/error-codes';
import { AuthenticationException } from '../../../common/exceptions/app.exception';
import { durationToSeconds } from '../../../common/utils/duration.util';
import { jwtConfig, type JwtConfig } from '../../../config/jwt.config';
import type {
  AccessTokenPayload,
  IssuedTokens,
  RefreshTokenPayload,
  TokenSubject,
} from '../interfaces/jwt-payload.interface';
import { RefreshTokensRepository } from '../repositories/refresh-tokens.repository';

const ALGORITHM = 'HS256';

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  const left = Buffer.from(a, 'hex');
  const right = Buffer.from(b, 'hex');
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Issues and verifies JWTs. Access and refresh tokens use different secrets
 * and carry a `typ` claim, so one can never be used as the other.
 */
@Injectable()
export class TokenService {
  private readonly accessTtlSeconds: number;
  private readonly refreshTtlSeconds: number;

  constructor(
    private readonly jwtService: JwtService,
    private readonly refreshTokensRepository: RefreshTokensRepository,
    @Inject(jwtConfig.KEY) private readonly config: JwtConfig,
  ) {
    this.accessTtlSeconds = durationToSeconds(config.accessExpiration);
    this.refreshTtlSeconds = durationToSeconds(config.refreshExpiration);
  }

  /**
   * Issues an access token plus a refresh token whose hash is stored in the
   * same transaction as the caller's other writes.
   */
  async issueTokens(
    user: TokenSubject,
    familyId: string = randomUUID(),
    transaction?: Transaction,
  ): Promise<IssuedTokens & { refreshTokenId: string }> {
    const refreshTokenId = randomUUID();
    const refreshTokenExpiresAt = new Date(
      Date.now() + this.refreshTtlSeconds * 1000,
    );

    const accessPayload: AccessTokenPayload = {
      sub: user.id,
      email: user.email,
      typ: 'access',
    };
    const refreshPayload: RefreshTokenPayload = {
      sub: user.id,
      jti: refreshTokenId,
      fam: familyId,
      typ: 'refresh',
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(accessPayload, {
        secret: this.config.accessSecret,
        expiresIn: this.accessTtlSeconds,
        issuer: this.config.issuer,
        audience: this.config.audience,
        algorithm: ALGORITHM,
      }),
      this.jwtService.signAsync(refreshPayload, {
        secret: this.config.refreshSecret,
        expiresIn: this.refreshTtlSeconds,
        issuer: this.config.issuer,
        audience: this.config.audience,
        algorithm: ALGORITHM,
      }),
    ]);

    await this.refreshTokensRepository.create(
      {
        id: refreshTokenId,
        userId: user.id,
        familyId,
        tokenHash: hashToken(refreshToken),
        expiresAt: refreshTokenExpiresAt,
      },
      transaction,
    );

    return {
      accessToken,
      accessTokenExpiresIn: this.accessTtlSeconds,
      refreshToken,
      refreshTokenExpiresAt,
      refreshTokenId,
    };
  }

  async verifyAccessToken(token: string): Promise<TokenSubject> {
    const payload = await this.verify<AccessTokenPayload>(
      token,
      this.config.accessSecret,
      {
        expired: ErrorCode.TokenExpired,
        invalid: ErrorCode.TokenInvalid,
      },
    );
    if (payload.typ !== 'access' || !payload.sub) {
      throw new AuthenticationException(
        'Invalid access token',
        ErrorCode.TokenInvalid,
      );
    }
    return { id: payload.sub, email: payload.email };
  }

  async verifyRefreshToken(token: string): Promise<RefreshTokenPayload> {
    const payload = await this.verify<RefreshTokenPayload>(
      token,
      this.config.refreshSecret,
      {
        expired: ErrorCode.RefreshTokenInvalid,
        invalid: ErrorCode.RefreshTokenInvalid,
      },
    );
    if (
      payload.typ !== 'refresh' ||
      !payload.sub ||
      !payload.jti ||
      !payload.fam
    ) {
      throw new AuthenticationException(
        'Invalid refresh token',
        ErrorCode.RefreshTokenInvalid,
      );
    }
    return payload;
  }

  /** Constant-time comparison of a presented token with a stored hash. */
  matchesHash(token: string, storedHash: string): boolean {
    return safeEqualHex(hashToken(token), storedHash);
  }

  private async verify<T extends object>(
    token: string,
    secret: string,
    codes: { expired: ErrorCode; invalid: ErrorCode },
  ): Promise<T> {
    try {
      return await this.jwtService.verifyAsync<T>(token, {
        secret,
        issuer: this.config.issuer,
        audience: this.config.audience,
        algorithms: [ALGORITHM],
      });
    } catch (error) {
      const expired =
        error instanceof Error && error.name === 'TokenExpiredError';
      throw new AuthenticationException(
        expired ? 'Token has expired' : 'Invalid token',
        expired ? codes.expired : codes.invalid,
      );
    }
  }
}
