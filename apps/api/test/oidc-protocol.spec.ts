import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createPkcePair,
  decryptOidcSecret,
  discoverOidcProvider,
  encryptOidcSecret,
  validateOidcIssuer,
  verifyOidcIdentityToken,
} from '../src/auth/oidc-protocol';

const issuer = 'https://identity.example.com';
const originalFetch = globalThis.fetch;
const originalEnv = {
  encryption: process.env.OIDC_ENCRYPTION_KEY,
  allowlist: process.env.OIDC_ISSUER_ALLOWLIST,
};

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalEnv.encryption === undefined) delete process.env.OIDC_ENCRYPTION_KEY;
  else process.env.OIDC_ENCRYPTION_KEY = originalEnv.encryption;
  if (originalEnv.allowlist === undefined) delete process.env.OIDC_ISSUER_ALLOWLIST;
  else process.env.OIDC_ISSUER_ALLOWLIST = originalEnv.allowlist;
  vi.restoreAllMocks();
});

describe('OIDC protocol building blocks', () => {
  it('encrypts client secrets and short-lived PKCE verifiers with authenticated encryption', () => {
    process.env.OIDC_ENCRYPTION_KEY = 'a'.repeat(64);
    const encrypted = encryptOidcSecret('server-side-secret');
    expect(decryptOidcSecret(encrypted.cipher, encrypted.nonce, encrypted.tag)).toBe(
      'server-side-secret',
    );
    expect(() =>
      decryptOidcSecret(encrypted.cipher, encrypted.nonce, Buffer.alloc(16).toString('base64url')),
    ).toThrow();
    const pair = createPkcePair();
    expect(pair.verifier.length).toBeGreaterThan(40);
    expect(pair.challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('accepts only HTTPS issuers explicitly allowlisted by deployment', () => {
    process.env.OIDC_ISSUER_ALLOWLIST = issuer;
    expect(validateOidcIssuer(`${issuer}/`)).toBe(issuer);
    expect(() => validateOidcIssuer('http://identity.example.test')).toThrow();
    expect(() => validateOidcIssuer('https://other.example.test')).toThrow();
  });

  it('requires matching discovery issuer and supported signed code-flow metadata', async () => {
    process.env.OIDC_ISSUER_ALLOWLIST = issuer;
    globalThis.fetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            issuer,
            authorization_endpoint: `${issuer}/authorize`,
            token_endpoint: `${issuer}/token`,
            jwks_uri: `${issuer}/jwks`,
            response_types_supported: ['code'],
            id_token_signing_alg_values_supported: ['RS256'],
          }),
          { status: 200 },
        ),
    ) as typeof fetch;
    await expect(discoverOidcProvider(issuer)).resolves.toMatchObject({ issuer });
    expect(globalThis.fetch).toHaveBeenCalledWith(
      `${issuer}/.well-known/openid-configuration`,
      expect.objectContaining({ redirect: 'error' }),
    );
  });

  it('uses the OIDC discovery path rules when an issuer contains a path', async () => {
    const pathIssuer = `${issuer}/tenant`;
    process.env.OIDC_ISSUER_ALLOWLIST = pathIssuer;
    globalThis.fetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            issuer: pathIssuer,
            authorization_endpoint: `${issuer}/authorize`,
            token_endpoint: `${issuer}/token`,
            jwks_uri: `${issuer}/jwks`,
            response_types_supported: ['code'],
            id_token_signing_alg_values_supported: ['RS256'],
          }),
          { status: 200 },
        ),
    ) as typeof fetch;
    await expect(discoverOidcProvider(pathIssuer)).resolves.toMatchObject({ issuer: pathIssuer });
    expect(globalThis.fetch).toHaveBeenCalledWith(
      `${issuer}/.well-known/openid-configuration/tenant`,
      expect.any(Object),
    );
  });

  it('verifies RS256 signatures, issuer, audience, nonce, time and verified email claims', async () => {
    process.env.OIDC_ISSUER_ALLOWLIST = issuer;
    const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const jwk = {
      ...publicKey.export({ format: 'jwk' }),
      kid: 'test-key',
      use: 'sig',
      alg: 'RS256',
    };
    globalThis.fetch = vi.fn(async (input) => {
      const url = String(input);
      if (url.endsWith('/.well-known/openid-configuration')) {
        return new Response(
          JSON.stringify({
            issuer,
            authorization_endpoint: `${issuer}/authorize`,
            token_endpoint: `${issuer}/token`,
            jwks_uri: `${issuer}/jwks`,
            response_types_supported: ['code'],
            id_token_signing_alg_values_supported: ['RS256'],
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ keys: [jwk] }), { status: 200 });
    }) as typeof fetch;
    const nonce = 'nonce-value-from-the-login-request';
    const now = Math.floor(Date.now() / 1000);
    const header = Buffer.from(
      JSON.stringify({ alg: 'RS256', kid: 'test-key', typ: 'JWT' }),
    ).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        iss: issuer,
        sub: 'provider-account-1',
        aud: 'helpflow-client',
        exp: now + 300,
        iat: now,
        nonce,
        email: 'agent@example.com',
        email_verified: true,
      }),
    ).toString('base64url');
    const signingInput = `${header}.${payload}`;
    const signature = sign('RSA-SHA256', Buffer.from(signingInput), privateKey).toString(
      'base64url',
    );
    const claims = await verifyOidcIdentityToken(`${signingInput}.${signature}`, {
      issuer,
      clientId: 'helpflow-client',
      nonceHash: createHash('sha256').update(nonce).digest('hex'),
    });
    expect(claims).toEqual({ issuer, subject: 'provider-account-1', email: 'agent@example.com' });
  });
});
