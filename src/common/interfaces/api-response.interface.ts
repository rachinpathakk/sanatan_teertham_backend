import type { ErrorCode } from '../constants/error-codes';

export interface PaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface ApiSuccessResponse<T = unknown> {
  success: true;
  statusCode: number;
  message: string;
  data: T;
  meta?: Record<string, unknown>;
  timestamp: string;
  path: string;
  requestId: string;
}

/** One entry in `errors`: which input failed and why. */
export interface ApiErrorDetail {
  field?: string;
  message: string;
  constraint?: string;
}

export interface ApiErrorResponse {
  success: false;
  statusCode: number;
  message: string;
  errorCode: ErrorCode | string;
  errors: ApiErrorDetail[];
  path: string;
  timestamp: string;
  requestId: string;
  /** Present only when NODE_ENV=development. Never sent in production. */
  debug?: { name: string; stack?: string };
}
