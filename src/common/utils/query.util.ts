import { Op, type WhereOptions } from 'sequelize';

/**
 * Escapes LIKE wildcards (and the escape character itself) so user input is
 * matched literally. PostgreSQL's default LIKE escape character is `\`.
 */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/**
 * Case-insensitive "contains" search over several columns, or undefined when
 * there is nothing to search for. Combine it with other filters via andWhere.
 */
export function searchWhere<T>(
  fields: Array<keyof T & string>,
  term: string | undefined,
): WhereOptions<T> | undefined {
  const trimmed = term?.trim();
  if (!trimmed) return undefined;
  const pattern = `%${escapeLike(trimmed)}%`;
  return {
    [Op.or]: fields.map((field) => ({ [field]: { [Op.iLike]: pattern } })),
  } as WhereOptions<T>;
}

function isEmptyCondition(condition: unknown): boolean {
  return (
    typeof condition === 'object' &&
    condition !== null &&
    condition.constructor === Object &&
    Reflect.ownKeys(condition).length === 0
  );
}

/** ANDs conditions together, skipping missing and empty ones. */
export function andWhere<T>(
  ...conditions: Array<WhereOptions<T> | undefined>
): WhereOptions<T> {
  const parts = conditions.filter(
    (condition): condition is WhereOptions<T> =>
      condition !== undefined && !isEmptyCondition(condition),
  );
  if (parts.length === 0) return {};
  if (parts.length === 1) return parts[0];
  return { [Op.and]: parts };
}

/** `{ [Op.gte]: from, [Op.lte]: to }` with only the bounds that are set. */
export function rangeWhere<V>(
  from: V | undefined,
  to: V | undefined,
): { [Op.gte]?: V; [Op.lte]?: V } | undefined {
  if (from === undefined && to === undefined) return undefined;
  return {
    ...(from !== undefined ? { [Op.gte]: from } : {}),
    ...(to !== undefined ? { [Op.lte]: to } : {}),
  };
}
