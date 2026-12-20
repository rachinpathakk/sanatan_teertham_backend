/** Header used to propagate the correlation id between services and clients. */
export const REQUEST_ID_HEADER = 'x-request-id';

/** Reflector metadata keys used by the global guards and interceptors. */
export const IS_PUBLIC_KEY = 'auth:isPublic';
export const ROLES_KEY = 'auth:roles';
export const PERMISSIONS_KEY = 'auth:permissions';
export const RESPONSE_MESSAGE_KEY = 'response:message';
export const SKIP_RESPONSE_WRAP_KEY = 'response:skipWrap';

export const DEFAULT_SUCCESS_MESSAGE = 'Request completed successfully';

export const PAGINATION = {
  DEFAULT_PAGE: 1,
  DEFAULT_LIMIT: 20,
  MAX_LIMIT: 100,
} as const;

/** Swagger security scheme name for bearer access tokens. */
export const BEARER_AUTH = 'access-token';
