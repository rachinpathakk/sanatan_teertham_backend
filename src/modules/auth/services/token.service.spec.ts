import { JwtService } from '@nestjs/jwt';

import { ErrorCode } from '../../../common/constants/error-codes';
import type { JwtConfig } from '../../../config/jwt.config';
import type { RefreshTokensRepository } from '../repositories/refresh-tokens.repository';
import { hashToken, TokenService } from './token.service';

const config: JwtConfig = {
  accessSecret: 'access-secret-for-unit-tests-0123456789',
  accessExpiration: '15m',
  refreshSecret: 'refresh-secret-for-unit-tests-0123456789',
  refreshExpiration: '7d',
  issuer: 'test-issuer',
  audience: 'test-audience',
};

const identity = {
  id: 'user-1',
  email: 'devotee@example.com',
};

describe('TokenService', () => {
  let jwt: JwtService;
  let repository: { create: jest.Mock };
  let service: TokenService;

  beforeEach(() => {
    jwt = new JwtService();
    repository = { create: jest.fn().mockResolvedValue(undefined) };
    service = new TokenService(
      jwt,
      repository as unknown as RefreshTokensRepository,
      config,
    );
  });

  it('issues a verifiable access token carrying the identity', async () => {
    const tokens = await service.issueTokens(identity);

    expect(tokens.accessTokenExpiresIn).toBe(900);
    await expect(
      service.verifyAccessToken(tokens.accessToken),
    ).resolves.toEqual(identity);
  });

  it('stores only the hash of the refresh token, keyed by its jti', async () => {
    const tokens = await service.issueTokens(identity, 'family-1');
    const stored = repository.create.mock.calls[0][0] as Record<
      string,
      unknown
    >;

    expect(stored).toMatchObject({
      id: tokens.refreshTokenId,
      userId: 'user-1',
      familyId: 'family-1',
    });
    expect(stored.tokenHash).toBe(hashToken(tokens.refreshToken));
    expect(JSON.stringify(stored)).not.toContain(tokens.refreshToken);

    const payload = await service.verifyRefreshToken(tokens.refreshToken);
    expect(payload).toMatchObject({
      sub: 'user-1',
      jti: tokens.refreshTokenId,
      fam: 'family-1',
      typ: 'refresh',
    });
  });

  it('does not accept a refresh token as an access token, or vice versa', async () => {
    const tokens = await service.issueTokens(identity);

    await expect(
      service.verifyAccessToken(tokens.refreshToken),
    ).rejects.toMatchObject({
      errorCode: ErrorCode.TokenInvalid,
    });
    await expect(
      service.verifyRefreshToken(tokens.accessToken),
    ).rejects.toMatchObject({
      errorCode: ErrorCode.RefreshTokenInvalid,
    });
  });

  it('rejects tokens signed with another secret or for another audience', async () => {
    const forged = await jwt.signAsync(
      { sub: 'user-1', email: 'x', typ: 'access' },
      {
        secret: 'attacker-secret-attacker-secret-0000',
        issuer: config.issuer,
        audience: config.audience,
      },
    );
    const wrongAudience = await jwt.signAsync(
      { sub: 'user-1', email: 'x', typ: 'access' },
      {
        secret: config.accessSecret,
        issuer: config.issuer,
        audience: 'other-app',
      },
    );

    await expect(service.verifyAccessToken(forged)).rejects.toMatchObject({
      errorCode: ErrorCode.TokenInvalid,
    });
    await expect(
      service.verifyAccessToken(wrongAudience),
    ).rejects.toMatchObject({ errorCode: ErrorCode.TokenInvalid });
  });

  it('reports expired access tokens as TOKEN_EXPIRED', async () => {
    const expired = await jwt.signAsync(
      {
        sub: 'user-1',
        email: 'x',

        typ: 'access',
        exp: Math.floor(Date.now() / 1000) - 10,
      },
      {
        secret: config.accessSecret,
        issuer: config.issuer,
        audience: config.audience,
      },
    );
    await expect(service.verifyAccessToken(expired)).rejects.toMatchObject({
      errorCode: ErrorCode.TokenExpired,
    });
  });

  it('compares token hashes correctly', () => {
    expect(service.matchesHash('abc', hashToken('abc'))).toBe(true);
    expect(service.matchesHash('abd', hashToken('abc'))).toBe(false);
    expect(service.matchesHash('abc', 'not-hex')).toBe(false);
  });
});
