import type { PaginationMeta } from '../interfaces/api-response.interface';

/**
 * A page of results. Return it from a controller and the response interceptor
 * emits `data: items` plus `meta.pagination`.
 */
export class PaginatedResult<T> {
  constructor(
    readonly items: T[],
    readonly pagination: PaginationMeta,
  ) {}

  static of<T>(
    items: T[],
    totalItems: number,
    page: number,
    limit: number,
  ): PaginatedResult<T> {
    return new PaginatedResult(
      items,
      buildPaginationMeta(totalItems, page, limit),
    );
  }

  map<R>(mapper: (item: T) => R): PaginatedResult<R> {
    return new PaginatedResult(this.items.map(mapper), this.pagination);
  }
}

export function buildPaginationMeta(
  totalItems: number,
  page: number,
  limit: number,
): PaginationMeta {
  const totalPages = limit > 0 ? Math.ceil(totalItems / limit) : 0;
  return {
    page,
    limit,
    totalItems,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1,
  };
}
