import { Injectable } from '@nestjs/common';
import argon2 from 'argon2';

/**
 * Password hashing with Argon2id (OWASP's first recommendation). Parameters
 * follow OWASP's guidance (m=19 MiB, t=2, p=1); argon2 encodes them into each
 * hash, so they can be raised later without invalidating existing hashes.
 */
@Injectable()
export class PasswordService {
  private static readonly OPTIONS = {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  } as const;

  /**
   * A real hash of a random value. Verifying against it when the user does not
   * exist keeps login timing the same for unknown emails and wrong passwords.
   */
  private readonly dummyHash: Promise<string> = argon2.hash(
    `dummy-${Math.random()}`,
    PasswordService.OPTIONS,
  );

  hash(plain: string): Promise<string> {
    return argon2.hash(plain, PasswordService.OPTIONS);
  }

  /** Never throws for a malformed hash; returns false instead. */
  async verify(
    plain: string,
    hash: string | null | undefined,
  ): Promise<boolean> {
    try {
      const valid = await argon2.verify(hash ?? (await this.dummyHash), plain);
      return Boolean(hash) && valid;
    } catch {
      return false;
    }
  }
}
