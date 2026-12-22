import { afterEach, describe, expect, it } from 'vitest';
import {
  createRecoveryCodes,
  createTotpSecret,
  decryptTotpSecret,
  encryptTotpSecret,
  totpProvisioningUri,
  verifyTotp,
} from '../src/auth/mfa';
import { hashSecret } from '../src/auth/security';

describe('TOTP and MFA secret utilities', () => {
  const priorKey = process.env.MFA_ENCRYPTION_KEY;
  afterEach(() => {
    if (priorKey === undefined) delete process.env.MFA_ENCRYPTION_KEY;
    else process.env.MFA_ENCRYPTION_KEY = priorKey;
  });

  it('verifies RFC 6238 SHA-1 TOTP values within a single time-step window', () => {
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    expect(verifyTotp(secret, '287082', 59_000)).toBe(true);
    expect(verifyTotp(secret, '287082', 59_000 + 120_000)).toBe(false);
    expect(verifyTotp(secret, 'abc123', 59_000)).toBe(false);
  });

  it('creates valid provisioning URIs and random Base32 secrets', () => {
    const secret = createTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]+$/);
    expect(totpProvisioningUri(secret, 'owner@example.test')).toContain('otpauth://totp/');
    expect(totpProvisioningUri(secret, 'owner@example.test')).toContain('issuer=HelpFlow');
  });

  it('encrypts secrets at rest and authenticates ciphertext', () => {
    process.env.MFA_ENCRYPTION_KEY = 'ab'.repeat(32);
    const secret = createTotpSecret();
    const encrypted = encryptTotpSecret(secret);
    expect(encrypted).not.toContain(secret);
    expect(decryptTotpSecret(encrypted)).toBe(secret);
    const [iv, tag, ciphertext] = encrypted.split('.');
    const tamperedTag = `${tag![0] === 'a' ? 'b' : 'a'}${tag!.slice(1)}`;
    expect(() => decryptTotpSecret(`${iv}.${tamperedTag}.${ciphertext}`)).toThrow();
  });

  it('returns one-time random recovery codes and stores only their digests', () => {
    const result = createRecoveryCodes();
    expect(result.codes).toHaveLength(10);
    expect(new Set(result.codes).size).toBe(10);
    expect(result.hashes).toEqual(result.codes.map(hashSecret));
    expect(result.hashes).not.toContain(result.codes[0]);
  });
});
