/** Drops keys whose value is `undefined` (PATCH semantics: absent = unchanged). */
export function pickDefined<T extends object>(input: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(input).filter(([, value]) => value !== undefined),
  ) as Partial<T>;
}

export type FieldChanges = Record<string, { from: unknown; to: unknown }>;

function comparable(value: unknown): unknown {
  return value instanceof Date ? value.toISOString() : value;
}

export const REDACTED = '[REDACTED]';

/**
 * The fields of `changes` whose value differs from `before`, as
 * `{ field: { from, to } }`, for audit records. Only keys present in `changes`
 * are compared. Fields listed in `redact` (personal data) are reported as
 * changed without their values.
 */
export function diffFields(
  before: Record<string, unknown>,
  changes: Record<string, unknown>,
  options: { redact?: readonly string[] } = {},
): FieldChanges {
  const result: FieldChanges = {};
  for (const [field, to] of Object.entries(changes)) {
    if (to === undefined) continue;
    const from = before[field];
    if (JSON.stringify(comparable(from)) !== JSON.stringify(comparable(to))) {
      result[field] = options.redact?.includes(field)
        ? { from: REDACTED, to: REDACTED }
        : { from: comparable(from) ?? null, to: comparable(to) };
    }
  }
  return result;
}
