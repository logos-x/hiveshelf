import { describe, expect, it } from 'vitest';
import { verify } from 'argon2';
import { PasswordHasherService } from './password-hasher.service.ts';

describe('PasswordHasherService', () => {
  const hasher = new PasswordHasherService();

  it('produces an Argon2id hash that verifies the original password', async () => {
    const password = 'Reading123!';
    const result = await hasher.hash(password);

    expect(result).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(result).not.toContain(password);
    expect(await verify(result, password)).toBe(true);
    expect(await verify(result, 'Different123!')).toBe(false);
  });

  it('uses a fresh salt for each hash', async () => {
    const password = 'Reading123!';

    const first = await hasher.hash(password);
    const second = await hasher.hash(password);

    expect(first).not.toBe(second);
    expect(await verify(first, password)).toBe(true);
    expect(await verify(second, password)).toBe(true);
  });

  it('preserves spaces, case and Unicode in the password', async () => {
    const password = '  ĐọcSách🔐123  ';
    const result = await hasher.hash(password);

    expect(await verify(result, password)).toBe(true);
    expect(await verify(result, password.trim())).toBe(false);
    expect(await verify(result, password.toLowerCase())).toBe(false);
  });
});
