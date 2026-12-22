import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../src/auth/auth.service';
import { hashPassword, hashSecret } from '../src/auth/security';
import { MfaChallengePurpose } from '../src/generated/prisma/enums';
import { createTotpSecret, encryptTotpSecret } from '../src/auth/mfa';

afterEach(() => vi.unstubAllEnvs());

describe('authentication lifecycle service', () => {
  it('stores only a digest of the opaque session and returns a user-safe profile', async () => {
    const passwordHash = await hashPassword('session test password 2026');
    const user = {
      id: 'user-1',
      email: 'member@example.test',
      name: 'Member',
      emailVerifiedAt: new Date(),
      isPlatformOwner: false,
      status: 'ACTIVE',
      passwordHash,
    };
    const createSession = vi.fn().mockResolvedValue({ id: 'session-1' });
    const prisma = {
      user: { findUnique: vi.fn().mockResolvedValue(user) },
      mfaFactor: { findUnique: vi.fn().mockResolvedValue(null) },
      membership: { findFirst: vi.fn().mockResolvedValue(null) },
      session: { create: createSession },
      auditEvent: { create: vi.fn().mockResolvedValue({}) },
    };
    const redis = { consumeRateLimit: vi.fn().mockResolvedValue(true) };
    const email = { send: vi.fn() };
    const service = new AuthService(prisma as never, redis as never, email as never);
    const result = await service.login(user.email, 'session test password 2026', '127.0.0.1:login');
    const persisted = createSession.mock.calls[0]?.[0] as {
      data: { tokenHash: string; userId: string; expiresAt: Date };
    };
    expect(result.sessionId).toBe('session-1');
    expect(result.token).not.toBe(persisted.data.tokenHash);
    expect(persisted.data.tokenHash).toBe(hashSecret(result.token));
    expect(persisted.data.userId).toBe(user.id);
    expect(result.user).not.toHaveProperty('passwordHash');
  });

  it('requires MFA enrollment after an organization enforcement date without issuing a session', async () => {
    const passwordHash = await hashPassword('session test password 2026');
    const user = {
      id: 'user-1',
      email: 'member@example.test',
      name: 'Member',
      emailVerifiedAt: new Date(),
      isPlatformOwner: false,
      status: 'ACTIVE',
      passwordHash,
    };
    const createChallenge = vi.fn().mockResolvedValue({ id: 'challenge-1' });
    const createSession = vi.fn();
    const prisma = {
      user: { findUnique: vi.fn().mockResolvedValue(user) },
      mfaFactor: { findUnique: vi.fn().mockResolvedValue(null) },
      membership: { findFirst: vi.fn().mockResolvedValue({ id: 'member-1' }) },
      mfaChallenge: { create: createChallenge },
      session: { create: createSession },
    };
    const service = new AuthService(
      prisma as never,
      { consumeRateLimit: vi.fn().mockResolvedValue(true) } as never,
      {} as never,
    );

    const result = await service.login(user.email, 'session test password 2026', 'ip:login');

    expect(result).toMatchObject({ mfaRequired: true, enrollmentRequired: true });
    expect(createChallenge.mock.calls[0][0].data).toMatchObject({
      userId: user.id,
      purpose: MfaChallengePurpose.REQUIRED_ENROLLMENT,
    });
    expect(createSession).not.toHaveBeenCalled();
  });

  it('preserves organization MFA enforcement for OIDC sign-in', async () => {
    const createChallenge = vi.fn().mockResolvedValue({ id: 'oidc-challenge' });
    const createSession = vi.fn();
    const user = {
      id: 'user-oidc',
      email: 'agent@example.test',
      name: 'Agent',
      emailVerifiedAt: new Date(),
      isPlatformOwner: false,
      status: 'ACTIVE',
      passwordHash: 'not-used',
    };
    const prisma = {
      user: { findFirst: vi.fn().mockResolvedValue(user) },
      mfaFactor: { findUnique: vi.fn().mockResolvedValue(null) },
      membership: { findFirst: vi.fn().mockResolvedValue({ id: 'member-oidc' }) },
      mfaChallenge: { create: createChallenge },
      session: { create: createSession },
    };
    const service = new AuthService(
      prisma as never,
      { consumeRateLimit: vi.fn().mockResolvedValue(true) } as never,
      {} as never,
    );
    const result = await service.completeOidcLogin(user.id, 'org-oidc');
    expect(result).toMatchObject({ mfaRequired: true, enrollmentRequired: true });
    expect(createChallenge.mock.calls[0][0].data).toMatchObject({
      userId: user.id,
      purpose: MfaChallengePurpose.REQUIRED_ENROLLMENT,
    });
    expect(createSession).not.toHaveBeenCalled();
  });

  it('consumes a recovery code and pre-auth challenge atomically before creating a session', async () => {
    vi.stubEnv('MFA_ENCRYPTION_KEY', 'cd'.repeat(32));
    const user = {
      id: 'user-1',
      email: 'member@example.test',
      name: 'Member',
      emailVerifiedAt: new Date(),
      isPlatformOwner: false,
      status: 'ACTIVE',
      passwordHash: 'unused',
    };
    const claimChallenge = vi.fn().mockResolvedValue({ count: 1 });
    const claimRecovery = vi.fn().mockResolvedValue({ count: 1 });
    const createSession = vi.fn().mockResolvedValue({ id: 'session-1' });
    const auditCreate = vi.fn().mockResolvedValue({});
    const tx = {
      mfaChallenge: { updateMany: claimChallenge },
      mfaRecoveryCode: { updateMany: claimRecovery },
      session: { create: createSession },
      auditEvent: { create: auditCreate },
    };
    const prisma = {
      mfaChallenge: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'challenge-1',
          userId: user.id,
          purpose: MfaChallengePurpose.LOGIN,
        }),
      },
      user: { findUnique: vi.fn().mockResolvedValue(user) },
      mfaFactor: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'factor-1',
          enabledAt: new Date(),
          encryptedSecret: encryptTotpSecret(createTotpSecret()),
        }),
      },
      $transaction: (operation: (value: typeof tx) => unknown) => operation(tx),
    };
    const service = new AuthService(
      prisma as never,
      { consumeRateLimit: vi.fn().mockResolvedValue(true) } as never,
      {} as never,
    );
    const recoveryCode = 'A1B2C3D4E5F60718293A4B5C';

    const result = await service.verifyMfaChallenge(
      'opaque-challenge-token',
      recoveryCode,
      'ip:mfa',
    );

    expect(result.sessionId).toBe('session-1');
    expect(claimChallenge).toHaveBeenCalledOnce();
    expect(claimRecovery.mock.calls[0][0].where).toMatchObject({
      factorId: 'factor-1',
      codeHash: hashSecret(recoveryCode),
      consumedAt: null,
    });
    expect(createSession.mock.calls[0][0].data.tokenHash).toBe(hashSecret(result.token));
  });

  it('returns an indistinguishable registration result for an existing account', async () => {
    const prisma = { user: { findUnique: vi.fn().mockResolvedValue({ id: 'existing' }) } };
    const redis = { consumeRateLimit: vi.fn().mockResolvedValue(true) };
    const email = { send: vi.fn() };
    const service = new AuthService(prisma as never, redis as never, email as never);
    const result = await service.register(
      { email: 'present@example.test', name: 'Test', password: 'long test pass 1234' },
      '127.0.0.1:register',
    );
    expect(result.message).toBe('If registration can proceed, a verification email has been sent.');
    expect(email.send).not.toHaveBeenCalled();
  });

  it('does not reveal whether an unknown address has an account during password recovery', async () => {
    const prisma = { user: { findUnique: vi.fn().mockResolvedValue(null) } };
    const redis = { consumeRateLimit: vi.fn().mockResolvedValue(true) };
    const email = { send: vi.fn() };
    const service = new AuthService(prisma as never, redis as never, email as never);
    const result = await service.forgotPassword('nobody@example.test', '127.0.0.1:forgot');
    expect(result.message).toBe(
      'If an active account matches that email, a reset link has been sent.',
    );
    expect(email.send).not.toHaveBeenCalled();
  });

  it('resets a password once and invalidates every active session', async () => {
    const updateUser = vi.fn().mockResolvedValue({});
    const consumeToken = vi.fn().mockResolvedValue({ count: 1 });
    const revokeSessions = vi.fn().mockResolvedValue({ count: 2 });
    const transaction = vi.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({
        emailToken: { updateMany: consumeToken },
        user: { update: updateUser },
        session: { updateMany: revokeSessions },
        auditEvent: { create: vi.fn().mockResolvedValue({}) },
      }),
    );
    const prisma = {
      emailToken: {
        findFirst: vi.fn().mockResolvedValue({ id: 'token-1', userId: 'user-1' }),
      },
      $transaction: transaction,
    };
    const service = new AuthService(
      prisma as never,
      { consumeRateLimit: vi.fn().mockResolvedValue(true) } as never,
      {} as never,
    );
    await service.resetPassword(
      'member@example.test',
      'valid-secret',
      'replacement password 2026',
      'ip:reset',
    );
    expect(transaction).toHaveBeenCalledOnce();
    expect(updateUser).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'user-1' },
        data: { passwordHash: expect.stringMatching(/^scrypt\$/) },
      }),
    );
    expect(revokeSessions).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'user-1', revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      }),
    );
  });
});
