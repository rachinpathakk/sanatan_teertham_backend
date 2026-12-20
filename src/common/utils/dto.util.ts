/** Copies the listed properties (as read through model getters) into a plain object. */
export function pickFields<T, K extends keyof T>(
  source: T,
  keys: readonly K[],
): Pick<T, K> {
  const result = {} as Pick<T, K>;
  for (const key of keys) {
    result[key] = source[key];
  }
  return result;
}

/** `value ?? null`, for optional model attributes in response DTOs. */
export function orNull<T>(value: T | null | undefined): T | null {
  return value ?? null;
}

/**
 * A request DTO's own fields as a plain object, ready to pass to a model's
 * create() or set(). (Spreading the class instance itself is flagged by lint.)
 */
export function plainFields<T extends object>(
  dto: T,
): { [K in keyof T]: T[K] } {
  return Object.assign({}, dto);
}
