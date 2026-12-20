import { durationToSeconds } from './duration.util';
import { parseBoolean, parseCsv } from './env.util';
import { buildPaginationMeta, PaginatedResult } from './pagination.util';
import { normalizeEmail } from './string.util';

describe('durationToSeconds', () => {
  it.each([
    ['30s', 30],
    ['15m', 900],
    ['12h', 43200],
    ['7d', 604800],
    ['1500ms', 2],
  ])('converts %s to %d seconds', (input, expected) => {
    expect(durationToSeconds(input)).toBe(expected);
  });

  it('rejects unknown formats', () => {
    expect(() => durationToSeconds('7 days')).toThrow('Invalid duration');
  });
});

describe('env utils', () => {
  it('parses booleans', () => {
    expect(parseBoolean('true')).toBe(true);
    expect(parseBoolean('1')).toBe(true);
    expect(parseBoolean('false')).toBe(false);
    expect(parseBoolean(undefined)).toBe(false);
    expect(parseBoolean('', true)).toBe(true);
  });

  it('parses comma-separated lists', () => {
    expect(parseCsv(' https://a.com, https://b.com ,,')).toEqual([
      'https://a.com',
      'https://b.com',
    ]);
    expect(parseCsv(undefined)).toEqual([]);
  });
});

describe('pagination', () => {
  it('computes page metadata', () => {
    expect(buildPaginationMeta(45, 2, 20)).toEqual({
      page: 2,
      limit: 20,
      totalItems: 45,
      totalPages: 3,
      hasNextPage: true,
      hasPreviousPage: true,
    });
    expect(buildPaginationMeta(0, 1, 20)).toMatchObject({
      totalPages: 0,
      hasNextPage: false,
      hasPreviousPage: false,
    });
  });

  it('maps items and keeps metadata', () => {
    const page = PaginatedResult.of([1, 2], 2, 1, 10).map((n) => n * 10);
    expect(page.items).toEqual([10, 20]);
    expect(page.pagination.totalItems).toBe(2);
  });
});

describe('normalizeEmail', () => {
  it('trims and lower-cases', () => {
    expect(normalizeEmail('  Devotee@Example.COM ')).toBe(
      'devotee@example.com',
    );
  });
});
