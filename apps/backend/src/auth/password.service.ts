import { randomInt } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';

// Argon2id (the library default) with OWASP-recommended cost settings.
const ARGON2_OPTIONS = {
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
};

// Unambiguous characters for temporary passwords (no 0/O, 1/l/I).
const TEMP_ALPHABET =
  'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

@Injectable()
export class PasswordService {
  /** A valid hash of a random value, used to keep timing equal for unknown emails. */
  private dummyHash: Promise<string> | undefined;

  hash(password: string): Promise<string> {
    return hash(password, ARGON2_OPTIONS);
  }

  async verify(passwordHash: string, password: string): Promise<boolean> {
    try {
      return await verify(passwordHash, password);
    } catch {
      return false;
    }
  }

  /** Spends the same time as a real check, then fails. */
  async verifyAgainstDummy(password: string): Promise<false> {
    this.dummyHash ??= this.hash(this.generateTemporaryPassword());
    await this.verify(await this.dummyHash, password);
    return false;
  }

  /** A random 14-character temporary password, e.g. "Hq7v-mK3p-Ws9d". */
  generateTemporaryPassword(): string {
    const part = () =>
      Array.from(
        { length: 4 },
        () => TEMP_ALPHABET[randomInt(TEMP_ALPHABET.length)],
      ).join('');
    return `${part()}-${part()}-${part()}`;
  }
}
