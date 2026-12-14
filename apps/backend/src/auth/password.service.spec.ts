import { PasswordService } from './password.service.js';

describe('PasswordService', () => {
  const service = new PasswordService();

  it('hashes with Argon2id and verifies the right password only', async () => {
    const hashed = await service.hash('correct horse battery');
    expect(hashed.startsWith('$argon2id$')).toBe(true);
    expect(hashed).not.toContain('correct horse battery');
    await expect(service.verify(hashed, 'correct horse battery')).resolves.toBe(
      true,
    );
    await expect(service.verify(hashed, 'wrong password')).resolves.toBe(false);
  });

  it('treats a malformed hash as a failed check', async () => {
    await expect(service.verify('not-a-hash', 'anything')).resolves.toBe(false);
  });

  it('generates readable, random temporary passwords', () => {
    const a = service.generateTemporaryPassword();
    const b = service.generateTemporaryPassword();
    expect(a).toMatch(/^[A-Za-z2-9]{4}-[A-Za-z2-9]{4}-[A-Za-z2-9]{4}$/);
    expect(a).not.toBe(b);
  });
});
