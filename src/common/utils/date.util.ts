/** True when `timeZone` is an IANA zone the runtime knows (e.g. "Asia/Kolkata"). */
export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

function part(
  date: Date,
  timeZone: string,
  type: 'year' | 'month' | 'day',
): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  return parts.find((p) => p.type === type)?.value ?? '';
}

/** Calendar year of `date` in `timeZone`. */
export function yearInTimeZone(date: Date, timeZone: string): number {
  return Number(part(date, timeZone, 'year'));
}

/** `YYYY-MM-DD` of `date` in `timeZone` (the local calendar date). */
export function dateOnlyInTimeZone(date: Date, timeZone: string): string {
  return `${part(date, timeZone, 'year')}-${part(date, timeZone, 'month')}-${part(date, timeZone, 'day')}`;
}

export const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

/** Compares two `YYYY-MM-DD` strings (lexicographic order is date order). */
export function compareDateOnly(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}
