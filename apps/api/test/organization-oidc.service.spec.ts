import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { OrganizationRole } from '../src/generated/prisma/enums';
import { OrganizationOidcService } from '../src/organizations/organization-oidc.service';
import { encryptOidcSecret } from '../src/auth/oidc-protocol';
import { hashSecret } from '../src/auth/security';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const issuer = 'https://identity.example.com';
const metadata = {
  issuer,
  authorization_endpoint: `${issuer}/authorize`,
  token_endpoint: `${issuer}/token`,
  jwks_uri: `${issuer}/jwks`,
  response_types_supported: ['code'],
  id_token_signing_alg_values_supported: ['RS256'],
};

describe('organization OIDC configuration and login flow', () => {
  it('restricts configuration to the Owner and stores only encrypted client secret data', async () => {
    vi.stubEnv('OIDC_ENCRYPTION_KEY', 'ab'.repeat(32));
    vi.stubEnv('OIDC_ISSUER_ALLOWLIST', issuer);
    vi.stubEnv('OIDC_CALLBACK_URL', 'http://localhost:4000/api/v1/auth/sso/callback');
    const upsert = vi.fn().mockResolvedValue({ issuer, clientId: 'client-id', enabled: false });
    const audit = vi.fn().mockResolvedValue({});
    const tx = { organizationOidcConfig: { upsert }, auditEvent: { create: audit } };
    const prisma = {
      organizationDomain: { count: vi.fn().mockResolvedValue(1) },
      $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
    };
    const service = new OrganizationOidcService(prisma as never, {} as never, {} as never);
    await expect(
      service.configure('org-1', 'admin-1', OrganizationRole.ADMIN, {
        issuer,
        clientId: 'client-id',
        clientSecret: 'client-secret-long-enough',
        enabled: false,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(upsert).not.toHaveBeenCalled();

    await service.configure('org-1', 'owner-1', OrganizationRole.OWNER, {
      issuer,
      clientId: 'client-id',
      clientSecret: 'client-secret-long-enough',
      enabled: false,
    });
    const data = upsert.mock.calls[0][0].create;
    expect(data.secretCipher).not.toBe('client-secret-long-enough');
    expect(data).toMatchObject({ organizationId: 'org-1', issuer, clientId: 'client-id' });
    expect(audit).toHaveBeenCalledOnce();
  });

  it('issues a code-flow authorization URL with PKCE and binds the browser to the transaction', async () => {
    vi.stubEnv('OIDC_ENCRYPTION_KEY', 'cd'.repeat(32));
    vi.stubEnv('OIDC_ISSUER_ALLOWLIST', issuer);
    vi.stubEnv('OIDC_CALLBACK_URL', 'http://localhost:4000/api/v1/auth/sso/callback');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(metadata), { status: 200 })),
    );
    const create = vi.fn().mockResolvedValue({ id: 'oidc-transaction-1' });
    const config = {
      enabled: true,
      issuer,
      clientId: 'client-id',
      secretCipher: 'cipher',
      secretNonce: 'nonce',
      secretTag: 'tag',
    };
    const prisma = {
      organizationDomain: {
        findFirst: vi.fn().mockResolvedValue({ organizationId: 'org-1' }),
        count: vi.fn().mockResolvedValue(1),
      },
      organizationOidcConfig: { findUnique: vi.fn().mockResolvedValue(config) },
      oidcLoginTransaction: { create, deleteMany: vi.fn().mockResolvedValue({ count: 0 }) },
    };
    const redis = { consumeRateLimit: vi.fn().mockResolvedValue(true) };
    const service = new OrganizationOidcService(prisma as never, {} as never, redis as never);
    const result = await service.start('example.com', '127.0.0.1');
    const authorization = new URL(result.authorizationUrl);
    expect(authorization.origin).toBe(`${issuer}`);
    expect(authorization.searchParams.get('response_type')).toBe('code');
    expect(authorization.searchParams.get('code_challenge_method')).toBe('S256');
    expect(authorization.searchParams.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(create.mock.calls[0][0].data).toMatchObject({ organizationId: 'org-1' });
    expect(create.mock.calls[0][0].data.stateHash).not.toBe(
      authorization.searchParams.get('state'),
    );
    expect(create.mock.calls[0][0].data.browserBindingHash).not.toBe(result.browserBindingToken);
  });

  it('rejects callback state without its short-lived browser binding before token exchange', async () => {
    const prisma = {
      oidcLoginTransaction: { findFirst: vi.fn().mockResolvedValue(null) },
    };
    const redis = { consumeRateLimit: vi.fn().mockResolvedValue(true) };
    const service = new OrganizationOidcService(prisma as never, {} as never, redis as never);
    await expect(
      service.callback('s'.repeat(48), 'auth-code', 'b'.repeat(48), '127.0.0.1'),
    ).rejects.toThrow('invalid or expired');
    expect(prisma.oidcLoginTransaction.findFirst).toHaveBeenCalledWith({
      where: expect.objectContaining({ browserBindingHash: expect.any(String), consumedAt: null }),
      include: { organization: { include: { oidcConfig: true } } },
    });
  });

  it('validates the callback and links only a pre-existing active member on a verified domain', async () => {
    vi.stubEnv('OIDC_ENCRYPTION_KEY', 'ef'.repeat(32));
    vi.stubEnv('OIDC_ISSUER_ALLOWLIST', issuer);
    const state = 's'.repeat(48);
    const browserBinding = 'b'.repeat(48);
    const nonce = 'login-nonce-value';
    const clientSecret = 'approved-client-secret';
    const verifier = 'short-lived-pkce-verifier-from-transaction';
    const encryptedSecret = encryptOidcSecret(clientSecret);
    const encryptedVerifier = encryptOidcSecret(verifier);
    const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const jwk = {
      ...publicKey.export({ format: 'jwk' }),
      kid: 'oidc-test-key',
      use: 'sig',
      alg: 'RS256',
    };
    const now = Math.floor(Date.now() / 1000);
    const header = Buffer.from(JSON.stringify({ alg: 'RS256', kid: 'oidc-test-key' })).toString(
      'base64url',
    );
    const payload = Buffer.from(
      JSON.stringify({
        iss: issuer,
        sub: 'agent-subject-42',
        aud: 'client-id',
        exp: now + 300,
        iat: now,
        nonce,
        email: 'agent@example.com',
        email_verified: true,
      }),
    ).toString('base64url');
    const signingInput = `${header}.${payload}`;
    const idToken = `${signingInput}.${sign('RSA-SHA256', Buffer.from(signingInput), privateKey).toString('base64url')}`;
    const transaction = {
      id: 'oidc-tx-1',
      organizationId: 'org-1',
      nonceHash: createHash('sha256').update(nonce).digest('hex'),
      verifierCipher: encryptedVerifier.cipher,
      verifierNonce: encryptedVerifier.nonce,
      verifierTag: encryptedVerifier.tag,
      redirectUri: 'https://api.helpflow.test/api/v1/auth/sso/callback',
      organization: {
        oidcConfig: {
          enabled: true,
          issuer,
          clientId: 'client-id',
          secretCipher: encryptedSecret.cipher,
          secretNonce: encryptedSecret.nonce,
          secretTag: encryptedSecret.tag,
        },
      },
    };
    const identityCreate = vi.fn().mockResolvedValue({ id: 'identity-1' });
    const tokenRequest = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/token')) {
        expect(init?.body).toBeInstanceOf(URLSearchParams);
        expect(String(init?.body)).toContain(`code_verifier=${verifier}`);
        const encodedClient = new URLSearchParams({ value: 'client-id' }).toString().slice(6);
        const encodedSecret = new URLSearchParams({ value: clientSecret }).toString().slice(6);
        expect(init?.headers).toMatchObject({
          authorization: `Basic ${Buffer.from(`${encodedClient}:${encodedSecret}`).toString('base64')}`,
        });
        return new Response(JSON.stringify({ id_token: idToken }), { status: 200 });
      }
      if (url.endsWith('/.well-known/openid-configuration'))
        return new Response(JSON.stringify(metadata), { status: 200 });
      return new Response(JSON.stringify({ keys: [jwk] }), { status: 200 });
    });
    vi.stubGlobal('fetch', tokenRequest);
    const prisma = {
      oidcLoginTransaction: {
        findFirst: vi.fn().mockResolvedValue(transaction),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      organizationDomain: {
        findFirst: vi.fn().mockResolvedValue({ id: 'domain-1' }),
      },
      membership: { findFirst: vi.fn().mockResolvedValue({ userId: 'member-1' }) },
      organizationOidcIdentity: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: identityCreate,
      },
      auditEvent: { create: vi.fn().mockResolvedValue({}) },
    };
    const auth = { completeOidcLogin: vi.fn().mockResolvedValue({ token: 'session' }) };
    const service = new OrganizationOidcService(
      prisma as never,
      auth as never,
      { consumeRateLimit: vi.fn().mockResolvedValue(true) } as never,
    );
    await expect(
      service.callback(state, 'authorization-code', browserBinding, '127.0.0.1'),
    ).resolves.toEqual({ token: 'session' });
    expect(prisma.oidcLoginTransaction.findFirst).toHaveBeenCalledWith({
      where: expect.objectContaining({
        stateHash: hashSecret(state),
        browserBindingHash: hashSecret(browserBinding),
      }),
      include: { organization: { include: { oidcConfig: true } } },
    });
    expect(identityCreate.mock.calls[0][0].data).toMatchObject({
      organizationId: 'org-1',
      userId: 'member-1',
      issuer,
      subject: 'agent-subject-42',
    });
    expect(auth.completeOidcLogin).toHaveBeenCalledWith('member-1', 'org-1');
  });
});
