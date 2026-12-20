import request from 'supertest';
import type { App } from 'supertest/types';

import { buildUserData } from '../../src/database/factories/user.factory';
import { PasswordService } from '../../src/modules/auth/services/password.service';
import { UsersRepository } from '../../src/modules/users/repositories/users.repository';
import type { TestApp } from './test-app';

export const TEST_PASSWORD = 'Passw0rd!test';

export interface StaffAccount {
  id: string;
  email: string;
  /** Bearer access token. */
  token: string;
}

/**
 * Creates an account holding the given system roles (granted straight in
 * `user_roles`, as an administrator would) and logs it in over HTTP, so the
 * token goes through the real guards.
 */
export async function createStaff(
  testApp: TestApp,
  roles: string[],
  label = roles.join('-') || 'norole',
): Promise<StaffAccount> {
  const email = `${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Math.random().toString(36).slice(2, 8)}@example.test`;
  const passwordHash = await testApp.module
    .get(PasswordService)
    .hash(TEST_PASSWORD);
  const user = await testApp.module
    .get(UsersRepository)
    .create(buildUserData({ email, passwordHash }));
  if (roles.length > 0) {
    await testApp.sequelize.query(
      `INSERT INTO user_roles (id, user_id, role_id, created_at)
       SELECT gen_random_uuid(), :userId, r.id, now() FROM roles r WHERE r.code IN (:roles)`,
      { replacements: { userId: user.id, roles } },
    );
  }
  const res = await request(testApp.app.getHttpServer() as App)
    .post('/api/v1/auth/login')
    .send({ email, password: TEST_PASSWORD })
    .expect(200);
  return {
    id: user.id,
    email,
    token: (res.body as { data: { tokens: { accessToken: string } } }).data
      .tokens.accessToken,
  };
}

/** `Authorization` header value for an account. */
export const bearer = (account: StaffAccount): string =>
  `Bearer ${account.token}`;
