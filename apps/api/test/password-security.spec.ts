import { describe, expect, it } from 'vitest';
import { createSecret, hashPassword, hashSecret, verifyPassword } from '../src/auth/security';

describe('authentication credential primitives', () => {
  it('stores a salted scrypt password hash and verifies only the correct password', async () => {
    const encoded = await hashPassword('a long test password 28');
    expect(encoded).not.toContain('a long test password 28');
    expect(await verifyPassword('a long test password 28', encoded)).toBe(true);
    expect(await verifyPassword('a different password', encoded)).toBe(false);
  });

  it('creates high-entropy URL-safe secrets and one-way hashes', () => {
    const token = createSecret();
    expect(token).toMatch(/^[A-Za-z0-9_-]{40,}$/);
    expect(hashSecret(token)).not.toContain(token);
    expect(hashSecret(token)).toHaveLength(64);
  });
});
