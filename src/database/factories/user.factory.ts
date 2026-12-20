import { randomUUID } from 'node:crypto';

import type { CreateUserData } from '../../modules/users/interfaces/user.interfaces';

/**
 * Test-data factory for users. Produces valid, unique data; override only what
 * a test cares about:
 *
 *   await usersRepository.create(buildUserData({ firstName: 'Meera' }));
 *
 * Roles live in `user_roles`; tests assign them separately.
 * `passwordHash` is a placeholder; tests that log in should go through
 * PasswordService or the /auth/register endpoint instead.
 */
export function buildUserData(
  overrides: Partial<CreateUserData> = {},
): CreateUserData {
  const unique = randomUUID().slice(0, 8);
  return {
    email: `user-${unique}@example.test`,
    passwordHash: `placeholder-hash-${unique}`,
    firstName: 'Test',
    lastName: `User ${unique}`,
    ...overrides,
  };
}
