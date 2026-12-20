/**
 * Stricter rate limit for unauthenticated writes (donations, event
 * registrations, contact inquiries, complaints), on top of the global limit.
 * Read lazily so env validation has already run.
 */
export const PUBLIC_FORM_THROTTLE = {
  default: {
    limit: (): number => Number(process.env.PUBLIC_FORM_THROTTLE_LIMIT ?? 10),
    ttl: (): number => Number(process.env.PUBLIC_FORM_THROTTLE_TTL_MS ?? 60000),
  },
};
