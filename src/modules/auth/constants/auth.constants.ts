export const PASSWORD_POLICY = {
  MIN_LENGTH: 8,
  MAX_LENGTH: 128,
  PATTERN: /^(?=.*[A-Za-z])(?=.*\d).+$/,
  MESSAGE: 'password must contain at least one letter and one digit',
} as const;

/**
 * Stricter rate limit for credential endpoints (login, register, refresh), on
 * top of the global limit. Read lazily so env validation has already run.
 */
export const AUTH_THROTTLE = {
  default: {
    limit: (): number => Number(process.env.AUTH_THROTTLE_LIMIT ?? 10),
    ttl: (): number => Number(process.env.AUTH_THROTTLE_TTL_MS ?? 60000),
  },
};
