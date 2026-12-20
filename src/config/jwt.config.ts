import { registerAs } from '@nestjs/config';

export const jwtConfig = registerAs('jwt', () => ({
  accessSecret: process.env.JWT_ACCESS_SECRET ?? '',
  accessExpiration: process.env.JWT_ACCESS_EXPIRATION ?? '15m',
  refreshSecret: process.env.JWT_REFRESH_SECRET ?? '',
  refreshExpiration: process.env.JWT_REFRESH_EXPIRATION ?? '7d',
  issuer: process.env.JWT_ISSUER ?? 'sanatan-teertham-api',
  audience: process.env.JWT_AUDIENCE ?? 'sanatan-teertham-clients',
}));

export type JwtConfig = ReturnType<typeof jwtConfig>;
