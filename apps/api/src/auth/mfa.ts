import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { ServiceUnavailableException } from '@nestjs/common';
import { hashSecret } from './security';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const OTP_STEP_MS = 30_000;
const OTP_DIGITS = 6;

export function createTotpSecret(): string {
  const bytes = randomBytes(20);
  let buffer = 0;
  let bits = 0;
  let encoded = '';
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      encoded += BASE32_ALPHABET[(buffer >>> bits) & 31];
    }
  }
  if (bits > 0) encoded += BASE32_ALPHABET[(buffer << (5 - bits)) & 31];
  return encoded;
}

function decodeBase32(value: string): Buffer {
  let buffer = 0;
  let bits = 0;
  const bytes: number[] = [];
  for (const character of value.replace(/=+$/g, '').toUpperCase()) {
    const digit = BASE32_ALPHABET.indexOf(character);
    if (digit < 0) throw new Error('Invalid TOTP secret.');
    buffer = (buffer << 5) | digit;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >>> bits) & 255);
    }
  }
  if (bytes.length < 16) throw new Error('Invalid TOTP secret.');
  return Buffer.from(bytes);
}

function totpAt(secret: string, timestamp: number): string {
  const counter = Math.floor(timestamp / OTP_STEP_MS);
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac('sha1', decodeBase32(secret)).update(message).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  const binary = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 10 ** OTP_DIGITS).padStart(OTP_DIGITS, '0');
}

export function verifyTotp(secret: string, code: string, now = Date.now()): boolean {
  if (!/^\d{6}$/.test(code)) return false;
  try {
    const received = Buffer.from(code);
    for (const step of [-1, 0, 1]) {
      const expected = Buffer.from(totpAt(secret, now + step * OTP_STEP_MS));
      if (timingSafeEqual(received, expected)) return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function totpProvisioningUri(secret: string, email: string, issuer = 'HelpFlow'): string {
  const label = `${issuer}:${email}`;
  const query = new URLSearchParams({
    secret,
    issuer,
    algorithm: 'SHA1',
    digits: '6',
    period: '30',
  });
  return `otpauth://totp/${encodeURIComponent(label)}?${query}`;
}

function encryptionKey(): Buffer {
  const configured = process.env.MFA_ENCRYPTION_KEY;
  if (!configured || !/^[0-9a-f]{64}$/i.test(configured))
    throw new ServiceUnavailableException('MFA encryption is not configured on the server.');
  return Buffer.from(configured, 'hex');
}

export function encryptTotpSecret(secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString('base64url')).join('.');
}

export function decryptTotpSecret(value: string): string {
  try {
    const [ivValue, tagValue, cipherValue, extra] = value.split('.');
    if (!ivValue || !tagValue || !cipherValue || extra) throw new Error('Invalid ciphertext.');
    const decipher = createDecipheriv(
      'aes-256-gcm',
      encryptionKey(),
      Buffer.from(ivValue, 'base64url'),
    );
    decipher.setAuthTag(Buffer.from(tagValue, 'base64url'));
    return Buffer.concat([
      decipher.update(Buffer.from(cipherValue, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  } catch (error) {
    if (error instanceof ServiceUnavailableException) throw error;
    throw new ServiceUnavailableException('MFA factor could not be decrypted.');
  }
}

export function createRecoveryCodes(count = 10): { codes: string[]; hashes: string[] } {
  const codes = Array.from({ length: count }, () => randomBytes(12).toString('hex').toUpperCase());
  return { codes, hashes: codes.map(hashSecret) };
}
