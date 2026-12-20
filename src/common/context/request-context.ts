import { AsyncLocalStorage } from 'node:async_hooks';

export interface RequestContextStore {
  requestId: string;
  ipAddress?: string;
  userAgent?: string;
  /** Set by JwtAuthGuard once the caller is authenticated. */
  userId?: string;
  userEmail?: string;
}

const storage = new AsyncLocalStorage<RequestContextStore>();

/**
 * Per-request context (correlation id, client address, current user) that
 * any service can read without the request object being passed down. Opened
 * by requestIdMiddleware for every HTTP request; the audit trail uses it to
 * record who did what, from where, under which request id.
 *
 * Outside an HTTP request (seeders, scripts, unit tests) `current()` returns
 * undefined, and callers must cope with that.
 */
export const RequestContext = {
  run<T>(store: RequestContextStore, callback: () => T): T {
    return storage.run(store, callback);
  },

  current(): RequestContextStore | undefined {
    return storage.getStore();
  },

  setUser(user: { id: string; email: string }): void {
    const store = storage.getStore();
    if (store) {
      store.userId = user.id;
      store.userEmail = user.email;
    }
  },
};
