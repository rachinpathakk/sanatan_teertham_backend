import { randomUUID } from 'node:crypto';

import { ErrorCode } from '../../src/common/constants/error-codes';
import { mapDatabaseError } from '../../src/common/filters/database-error.mapper';
import { buildUserData } from '../../src/database/factories/user.factory';
import { TransactionManager } from '../../src/database/transaction.manager';
import { RefreshTokensRepository } from '../../src/modules/auth/repositories/refresh-tokens.repository';
import { UsersRepository } from '../../src/modules/users/repositories/users.repository';
import { createTestApp, truncateAll, type TestApp } from '../utils/test-app';

/**
 * Repositories and transactions against a real PostgreSQL (the migrated test
 * database). These verify what mocks cannot: constraints, SQL behaviour,
 * atomicity and concurrency.
 */
describe('Database integration', () => {
  let testApp: TestApp;
  let users: UsersRepository;
  let refreshTokens: RefreshTokensRepository;
  let transactions: TransactionManager;

  beforeAll(async () => {
    testApp = await createTestApp();
    users = testApp.module.get(UsersRepository);
    refreshTokens = testApp.module.get(RefreshTokensRepository);
    transactions = testApp.module.get(TransactionManager);
  });

  beforeEach(() => truncateAll(testApp.sequelize));
  afterAll(() => testApp.close());

  const tokenData = (
    userId: string,
    overrides: Record<string, unknown> = {},
  ) => ({
    id: randomUUID(),
    userId,
    familyId: randomUUID(),
    tokenHash: randomUUID().replace(/-/g, '').padEnd(64, '0'),
    expiresAt: new Date(Date.now() + 60_000),
    ...overrides,
  });

  describe('UsersRepository', () => {
    it('creates users with generated UUIDs, defaults and timestamps', async () => {
      const user = await users.create(buildUserData());

      expect(user.id).toMatch(/^[0-9a-f-]{36}$/);
      expect(user.isActive).toBe(true);
      expect(user.createdAt).toBeInstanceOf(Date);
    });

    it('excludes passwordHash by default and includes it only in the credentials lookup', async () => {
      const created = await users.create(
        buildUserData({ email: 'scope@example.test' }),
      );

      const regular = await users.findById(created.id);
      const withPassword =
        await users.findByEmailWithPassword('scope@example.test');

      expect(regular?.get('passwordHash')).toBeUndefined();
      expect(withPassword?.passwordHash).toBe(created.passwordHash);
    });

    it('enforces unique emails at the database level', async () => {
      await users.create(buildUserData({ email: 'dup@example.test' }));
      const error = await users
        .create(buildUserData({ email: 'dup@example.test' }))
        .catch((e: unknown) => e);

      expect(mapDatabaseError(error)).toMatchObject({
        status: 409,
        errorCode: ErrorCode.UniqueConstraintViolation,
      });
    });

    it('rejects non-lower-case emails via a CHECK constraint', async () => {
      const error = await users
        .create(buildUserData({ email: 'Mixed@Example.test' }))
        .catch((e: unknown) => e);
      expect(mapDatabaseError(error)).toMatchObject({
        status: 400,
        errorCode: ErrorCode.CheckConstraintViolation,
      });
    });

    it('paginates and filters with selected attributes only', async () => {
      for (let i = 0; i < 5; i++) await users.create(buildUserData());
      const admin = await users.create(buildUserData());
      await testApp.sequelize.query(
        "INSERT INTO user_roles (id, user_id, role_id, created_at) SELECT gen_random_uuid(), :id, id, now() FROM roles WHERE code = 'ADMIN'",
        { replacements: { id: admin.id } },
      );

      const page = await users.findPage({
        offset: 2,
        limit: 2,
        sortOrder: 'DESC',
      });
      const admins = await users.findPage({
        offset: 0,
        limit: 10,
        sortOrder: 'DESC',
        roleCode: 'ADMIN',
      });

      expect(page.count).toBe(6);
      expect(admins.count).toBe(1);
      expect(admins.rows[0].id).toBe(admin.id);
      expect(page.rows).toHaveLength(2);
      expect(page.rows[0].get('passwordHash')).toBeUndefined();
    });
  });

  describe('RefreshTokensRepository', () => {
    it('rejects tokens for non-existent users (foreign key)', async () => {
      const error = await refreshTokens
        .create(tokenData(randomUUID()))
        .catch((e: unknown) => e);
      expect(mapDatabaseError(error)).toMatchObject({
        status: 409,
        errorCode: ErrorCode.ForeignKeyViolation,
      });
    });

    it('lets exactly one of many concurrent revocations win', async () => {
      const user = await users.create(buildUserData());
      const token = await refreshTokens.create(tokenData(user.id));

      const results = await Promise.all(
        Array.from({ length: 5 }, () =>
          refreshTokens.revokeIfActive(token.id, null),
        ),
      );

      expect(results.filter(Boolean)).toHaveLength(1);
    });

    it('does not revoke expired tokens as if they were active', async () => {
      const user = await users.create(buildUserData());
      const token = await refreshTokens.create(
        tokenData(user.id, { expiresAt: new Date(Date.now() - 1000) }),
      );
      await expect(refreshTokens.revokeIfActive(token.id, null)).resolves.toBe(
        false,
      );
    });

    it('revokes a whole family, and all tokens of a user', async () => {
      const user = await users.create(buildUserData());
      const familyId = randomUUID();
      await refreshTokens.create(tokenData(user.id, { familyId }));
      await refreshTokens.create(tokenData(user.id, { familyId }));
      await refreshTokens.create(tokenData(user.id));

      await expect(refreshTokens.revokeFamily(familyId)).resolves.toBe(2);
      await expect(refreshTokens.revokeAllForUser(user.id)).resolves.toBe(1);
    });

    it('deletes tokens when their user is deleted (ON DELETE CASCADE)', async () => {
      const user = await users.create(buildUserData());
      const token = await refreshTokens.create(tokenData(user.id));

      await user.destroy();

      await expect(refreshTokens.findById(token.id)).resolves.toBeNull();
    });
  });

  describe('TransactionManager', () => {
    it('commits all writes when the callback succeeds', async () => {
      const userId = await transactions.run(async (transaction) => {
        const user = await users.create(buildUserData(), transaction);
        await refreshTokens.create(tokenData(user.id), transaction);
        return user.id;
      });

      await expect(users.findById(userId)).resolves.not.toBeNull();
    });

    it('rolls back every write when the callback throws, and re-throws the error', async () => {
      const email = 'rollback@example.test';

      const error = await transactions
        .run(async (transaction) => {
          const user = await users.create(
            buildUserData({ email }),
            transaction,
          );
          // Fails (FK violation) after the user insert succeeded.
          await refreshTokens.create(tokenData(randomUUID()), transaction);
          return user;
        })
        .catch((e: unknown) => e);

      expect(mapDatabaseError(error)?.errorCode).toBe(
        ErrorCode.ForeignKeyViolation,
      );
      await expect(users.findByEmail(email)).resolves.toBeNull();
    });
  });
});
