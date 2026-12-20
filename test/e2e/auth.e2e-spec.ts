import request from 'supertest';
import type { App } from 'supertest/types';

import { SystemRole } from '../../src/common/enums/role.enum';
import { createStaff, TEST_PASSWORD } from '../utils/fixtures';
import { createTestApp, truncateAll, type TestApp } from '../utils/test-app';

interface Tokens {
  accessToken: string;
  refreshToken: string;
}

const PASSWORD = 'Passw0rd!test';

/** Full authentication and authorization flows over HTTP and a real database. */
describe('Auth & users (e2e)', () => {
  let testApp: TestApp;
  let server: App;

  beforeAll(async () => {
    testApp = await createTestApp();
    server = testApp.app.getHttpServer() as App;
  });

  beforeEach(() => truncateAll(testApp.sequelize));
  afterAll(() => testApp.close());

  async function register(
    email = 'devotee@example.test',
  ): Promise<Tokens & { userId: string }> {
    const res = await request(server)
      .post('/api/v1/auth/register')
      .send({
        email,
        password: PASSWORD,
        firstName: 'Arjun',
        lastName: 'Sharma',
      })
      .expect(201);
    return { ...res.body.data.tokens, userId: res.body.data.user.id };
  }

  async function login(email: string, password = PASSWORD): Promise<Tokens> {
    const res = await request(server)
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);
    return res.body.data.tokens;
  }

  /** Creates a user holding a role directly (roles are not self-assignable). */
  async function createUserWithRole(role: SystemRole): Promise<string> {
    return (await createStaff(testApp, [role])).email;
  }

  describe('POST /auth/register', () => {
    it('creates an account without any role and returns tokens', async () => {
      const res = await request(server)
        .post('/api/v1/auth/register')
        .send({
          email: 'New.Devotee@Example.test',
          password: PASSWORD,
          firstName: 'Arjun',
        })
        .expect(201);

      expect(res.body).toMatchObject({
        success: true,
        statusCode: 201,
        message: 'Registration successful',
        data: {
          user: {
            email: 'new.devotee@example.test',
            roles: [],
            permissions: [],
            isActive: true,
          },
          tokens: { tokenType: 'Bearer', accessTokenExpiresIn: 900 },
        },
      });
      expect(res.body.data.user.passwordHash).toBeUndefined();
    });

    it('rejects a duplicate email regardless of case', async () => {
      await register('taken@example.test');
      const res = await request(server)
        .post('/api/v1/auth/register')
        .send({
          email: 'TAKEN@example.test',
          password: PASSWORD,
          firstName: 'X',
        })
        .expect(409);

      expect(res.body.errorCode).toBe('EMAIL_ALREADY_REGISTERED');
    });

    it('does not allow choosing a role', async () => {
      const res = await request(server)
        .post('/api/v1/auth/register')
        .send({
          email: 'sneaky@example.test',
          password: PASSWORD,
          firstName: 'X',
          role: 'SUPER_ADMIN',
        })
        .expect(400);

      expect(res.body.errors[0]).toMatchObject({
        field: 'role',
        constraint: 'whitelistValidation',
      });
    });
  });

  describe('POST /auth/login', () => {
    it('returns tokens that grant access to protected routes', async () => {
      await register('login@example.test');
      const { accessToken } = await login('login@example.test');

      const me = await request(server)
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      expect(me.body.data).toMatchObject({
        email: 'login@example.test',
        lastLoginAt: expect.any(String),
      });
    });

    it('gives the same 401 for a wrong password and an unknown email', async () => {
      await register('known@example.test');

      const wrongPassword = await request(server)
        .post('/api/v1/auth/login')
        .send({ email: 'known@example.test', password: 'Wrong-passw0rd' })
        .expect(401);
      const unknownEmail = await request(server)
        .post('/api/v1/auth/login')
        .send({ email: 'unknown@example.test', password: 'Wrong-passw0rd' })
        .expect(401);

      expect(wrongPassword.body.errorCode).toBe('INVALID_CREDENTIALS');
      expect(unknownEmail.body.message).toBe(wrongPassword.body.message);
    });
  });

  describe('POST /auth/refresh', () => {
    it('rotates tokens; the old refresh token stops working', async () => {
      const first = await register();

      const res = await request(server)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: first.refreshToken })
        .expect(200);
      const second: Tokens = res.body.data.tokens;

      expect(second.refreshToken).not.toBe(first.refreshToken);
      await request(server)
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${second.accessToken}`)
        .expect(200);
    });

    it('detects reuse and revokes the entire session', async () => {
      const first = await register();
      const rotated = await request(server)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: first.refreshToken });
      const second: Tokens = rotated.body.data.tokens;

      const reuse = await request(server)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: first.refreshToken })
        .expect(401);
      expect(reuse.body.errorCode).toBe('REFRESH_TOKEN_REUSED');

      // The legitimate successor is revoked too: the session is over.
      await request(server)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: second.refreshToken })
        .expect(401);
    });

    it('only one of two concurrent refreshes with the same token succeeds', async () => {
      const { refreshToken } = await register();

      const responses = await Promise.all([
        request(server).post('/api/v1/auth/refresh').send({ refreshToken }),
        request(server).post('/api/v1/auth/refresh').send({ refreshToken }),
      ]);

      expect(responses.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        200, 401,
      ]);
    });

    it('rejects an access token presented as a refresh token', async () => {
      const { accessToken } = await register();
      const res = await request(server)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: accessToken })
        .expect(401);
      expect(res.body.errorCode).toBe('REFRESH_TOKEN_INVALID');
    });
  });

  describe('logout', () => {
    it('POST /auth/logout ends that session', async () => {
      const tokens = await register();

      await request(server)
        .post('/api/v1/auth/logout')
        .set('Authorization', `Bearer ${tokens.accessToken}`)
        .send({ refreshToken: tokens.refreshToken })
        .expect(200);

      const res = await request(server)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: tokens.refreshToken })
        .expect(401);
      expect(res.body.errorCode).toBe('REFRESH_TOKEN_INVALID');
    });

    it('POST /auth/logout-all ends every session', async () => {
      const first = await register('multi@example.test');
      const second = await login('multi@example.test');

      await request(server)
        .post('/api/v1/auth/logout-all')
        .set('Authorization', `Bearer ${second.accessToken}`)
        .expect(200);

      for (const refreshToken of [first.refreshToken, second.refreshToken]) {
        await request(server)
          .post('/api/v1/auth/refresh')
          .send({ refreshToken })
          .expect(401);
      }
    });

    it('requires authentication', async () => {
      await request(server).post('/api/v1/auth/logout-all').expect(401);
    });
  });

  describe('permission-based access to /users', () => {
    it('forbids accounts without users.read from listing users', async () => {
      const { accessToken } = await register();
      const res = await request(server)
        .get('/api/v1/users')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(403);
      expect(res.body.errorCode).toBe('INSUFFICIENT_PERMISSIONS');
    });

    it('lets ADMIN list users with pagination metadata', async () => {
      await register('a@devotees.test');
      await register('b@devotees.test');
      const { accessToken } = await login(
        await createUserWithRole(SystemRole.Admin),
      );

      const res = await request(server)
        .get('/api/v1/users?page=1&limit=2&search=devotees.test')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(res.body.data).toHaveLength(2);
      expect(res.body.meta.pagination).toEqual({
        page: 1,
        limit: 2,
        totalItems: 2,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      });
    });

    it('lets SUPER_ADMIN read users through its users.read grant', async () => {
      const { userId } = await register();
      const { accessToken } = await login(
        await createUserWithRole(SystemRole.SuperAdmin),
      );

      await request(server)
        .get(`/api/v1/users/${userId}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
    });

    it('validates the id parameter and returns 404 for unknown users', async () => {
      const { accessToken } = await login(
        await createUserWithRole(SystemRole.Admin),
      );

      const invalid = await request(server)
        .get('/api/v1/users/not-a-uuid')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(400);
      expect(invalid.body.errors).toEqual([
        {
          field: 'id',
          message: 'id must be a valid UUID',
          constraint: 'isUuid',
        },
      ]);

      const missing = await request(server)
        .get('/api/v1/users/7c9e6679-7425-40de-944b-e07fc1f90ae7')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(404);
      expect(missing.body.errorCode).toBe('USER_NOT_FOUND');
    });
  });
  describe('admin write routes', () => {
    const temple = {
      name: 'Guard Test Temple',
      addressLine1: 'Main road',
      city: 'Ayodhya',
      state: 'Uttar Pradesh',
      country: 'India',
    };

    it('reject anonymous callers with 401', async () => {
      await request(server)
        .post('/api/v1/admin/temples')
        .send(temple)
        .expect(401);
      await request(server).get('/api/v1/admin/temples').expect(401);
    });

    it('reject a logged-in account without an admin role with 403', async () => {
      const { accessToken } = await register('no-role@example.test');

      await request(server)
        .post('/api/v1/admin/temples')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(temple)
        .expect(403);
      await request(server)
        .get('/api/v1/admin/temples')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(403);
    });

    it('let an administrator through', async () => {
      const { accessToken } = await login(
        await createUserWithRole(SystemRole.Admin),
      );

      await request(server)
        .post('/api/v1/admin/temples')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(temple)
        .expect(201);
    });
  });
});

/** The production default: AUTH_PUBLIC_REGISTRATION_ENABLED unset (false). */
describe('Auth with public registration disabled (e2e)', () => {
  let testApp: TestApp;
  let server: App;

  beforeAll(async () => {
    testApp = await createTestApp({
      app: { publicRegistrationEnabled: false },
    });
    server = testApp.app.getHttpServer() as App;
  });

  beforeEach(() => truncateAll(testApp.sequelize));
  afterAll(() => testApp.close());

  it('answers 404 to /auth/register and creates no user', async () => {
    await request(server)
      .post('/api/v1/auth/register')
      .send({
        email: 'outsider@example.test',
        password: PASSWORD,
        firstName: 'Out',
      })
      .expect(404);

    const [rows] = await testApp.sequelize.query(
      "SELECT count(*)::int AS n FROM users WHERE email = 'outsider@example.test'",
    );
    expect(rows).toEqual([{ n: 0 }]);
  });

  it('still lets a seeded/admin-created account log in and read /users/me', async () => {
    const { email } = await createStaff(testApp, [SystemRole.Admin]);
    const login = await request(server)
      .post('/api/v1/auth/login')
      .send({ email, password: TEST_PASSWORD })
      .expect(200);

    const me = await request(server)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${login.body.data.tokens.accessToken}`)
      .expect(200);
    expect(me.body.data.roles).toEqual([SystemRole.Admin]);
  });
});
