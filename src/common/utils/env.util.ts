/** Parses "true"/"false"/"1"/"0" style values. Joi has already validated them. */
export function parseBoolean(
  value: string | undefined,
  fallback = false,
): boolean {
  if (value === undefined || value === '') {
    return fallback;
  }
  return ['true', '1', 'yes', 'on'].includes(value.trim().toLowerCase());
}

/** Splits a comma-separated list, trimming entries and dropping empty ones. */
export function parseCsv(value: string | undefined): string[] {
  if (!value) {
    return [];
  }
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}
