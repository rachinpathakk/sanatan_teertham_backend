/**
 * Access tokens identify the user only. Roles and permissions are NOT embedded:
 * JwtAuthGuard loads them from the database on every request, so revoking a
 * role or disabling an account takes effect immediately.
 */
export interface AccessTokenPayload {
  sub: string;
  email: string;
  typ: 'access';
}

/** The identity carried by an access token. */
export interface TokenSubject {
  id: string;
  email: string;
}

export interface RefreshTokenPayload {
  sub: string;
  /** Refresh token row id. */
  jti: string;
  /** Token family id (one per login session). */
  fam: string;
  typ: 'refresh';
}

export interface IssuedTokens {
  accessToken: string;
  accessTokenExpiresIn: number;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
}
