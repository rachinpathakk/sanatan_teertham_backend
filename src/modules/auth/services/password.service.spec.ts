import { PasswordService } from './password.service';

// Real Argon2id is deliberately slow and memory-hard; under parallel workers
// and coverage instrumentation it can exceed Jest's default 5s.
jest.setTimeout(30_000);

describe('PasswordService', () => {
  const service = new PasswordService();

  it('hashes with Argon2id and a per-hash salt', async () => {
    const first = await service.hash('Passw0rd!');
    const second = await service.hash('Passw0rd!');

    expect(first).toMatch(/^\$argon2id\$/);
    expect(first).not.toBe(second);
    expect(first).not.toContain('Passw0rd!');
  });

  it('verifies the right password only', async () => {
    const hash = await service.hash('Passw0rd!');

    await expect(service.verify('Passw0rd!', hash)).resolves.toBe(true);
    await expect(service.verify('passw0rd!', hash)).resolves.toBe(false);
  });

  it('returns false (does not throw) for missing or malformed hashes', async () => {
    await expect(service.verify('anything', undefined)).resolves.toBe(false);
    await expect(service.verify('anything', 'not-a-hash')).resolves.toBe(false);
  });
});
