import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/database/prisma.service';

const enabled = process.env.HF_RUN_DATABASE_INTEGRATION === '1';
const origin = 'http://localhost:3000';
const password = 'phase two integration password';

describe.runIf(enabled)('authentication and organization database integration', () => {
  let app: INestApplication;
  let baseUrl: string;
  let prisma: PrismaService;
  let emailDirectory: string;
  const clientAddress = `127.${[...randomBytes(3)].join('.')}`;

  async function call(
    path: string,
    options: { method?: string; body?: unknown; cookie?: string; ip?: string } = {},
  ) {
    const response = await fetch(`${baseUrl}/api/v1${path}`, {
      method: options.method ?? 'GET',
      headers: {
        'x-forwarded-for': options.ip ?? clientAddress,
        ...(options.method && options.method !== 'GET'
          ? { origin, 'content-type': 'application/json' }
          : {}),
        ...(options.cookie ? { cookie: options.cookie } : {}),
      },
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    });
    const payload = await response.json().catch(() => ({}));
    return { response, payload: payload as Record<string, unknown> };
  }

  async function latestEmail(subject: string, recipient: string) {
    const files = await readdir(emailDirectory);
    const messages = await Promise.all(
      files.map(async (file) => {
        const value = JSON.parse(await readFile(join(emailDirectory, file), 'utf8')) as {
          to: string;
          subject: string;
          text: string;
          createdAt: string;
        };
        return { ...value, file };
      }),
    );
    const message = messages
      .filter((value) => value.subject === subject)
      .filter((value) => value.to === recipient)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    if (!message) throw new Error(`Expected local email was not written: ${subject}`);
    return message;
  }

  async function createAccount(label: string) {
    const accountIp = `127.${[...randomBytes(3)].join('.')}`;
    const email = `hf-${label}-${randomUUID()}@example.test`;
    const registration = await call('/auth/register', {
      method: 'POST',
      ip: accountIp,
      body: { email, name: label, password },
    });
    expect(registration.response.status).toBe(201);
    const verification = await latestEmail('Verify your HelpFlow email', email);
    const verifyUrl = new URL(verification.text.match(/https?:\/\/\S+/)?.[0] ?? '');
    const verifyData = new URLSearchParams(verifyUrl.hash.slice(1));
    const verified = await call('/auth/verify-email', {
      method: 'POST',
      ip: accountIp,
      body: { email: verifyData.get('email'), token: verifyData.get('token') },
    });
    expect(verified.response.status).toBe(200);
    const login = await call('/auth/login', {
      method: 'POST',
      ip: accountIp,
      body: { email, password },
    });
    expect(login.response.status).toBe(200);
    const setCookie = login.response.headers.getSetCookie()[0];
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Strict');
    return { email, cookie: setCookie.split(';')[0]! };
  }

  async function createInvite(cookie: string, organizationId: string, email: string, role: string) {
    const created = await call(`/organizations/${organizationId}/invitations`, {
      method: 'POST',
      cookie,
      body: { email, role },
    });
    return created;
  }

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.WEB_ORIGIN = origin;
    emailDirectory = await mkdtemp(join(tmpdir(), 'helpflow-phase2-'));
    process.env.EMAIL_SINK_DIR = emailDirectory;
    const [{ NestFactory }, { AppModule }, { configureApplication }, { parseApiEnvironment }] =
      await Promise.all([
        import('@nestjs/core'),
        import('../src/app.module'),
        import('../src/configure-application'),
        import('../src/config/environment'),
      ]);
    app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
    configureApplication(app, parseApiEnvironment(process.env), app.get(PrismaService));
    app.getHttpAdapter().getInstance().set('trust proxy', true);
    await app.listen(0, '127.0.0.1');
    const address = app.getHttpServer().address();
    if (!address || typeof address === 'string')
      throw new Error('Test API did not bind a TCP port.');
    baseUrl = `http://127.0.0.1:${address.port}`;
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    if (app) await app.close();
    if (emailDirectory) await rm(emailDirectory, { recursive: true, force: true });
  });

  it('verifies accounts, creates revocable sessions, resets passwords, and logs out', async () => {
    const account = await createAccount('owner');
    const me = await call('/auth/me', { cookie: account.cookie });
    expect(me.response.status).toBe(200);
    expect((me.payload.user as { email: string }).email).toBe(account.email);
    const sessions = await call('/auth/sessions', { cookie: account.cookie });
    expect((sessions.payload.sessions as unknown[]).length).toBeGreaterThan(0);

    const forgot = await call('/auth/forgot-password', {
      method: 'POST',
      body: { email: account.email },
    });
    expect(forgot.response.status).toBe(200);
    const resetMail = await latestEmail('Reset your HelpFlow password', account.email);
    const resetUrl = new URL(resetMail.text.match(/https?:\/\/\S+/)?.[0] ?? '');
    const resetData = new URLSearchParams(resetUrl.hash.slice(1));
    const replacement = 'a replacement password 2030';
    const reset = await call('/auth/reset-password', {
      method: 'POST',
      body: { email: account.email, token: resetData.get('token'), password: replacement },
    });
    expect(reset.response.status).toBe(200);
    expect((await call('/auth/me', { cookie: account.cookie })).response.status).toBe(401);
    const login = await call('/auth/login', {
      method: 'POST',
      body: { email: account.email, password: replacement },
    });
    const newCookie = login.response.headers.getSetCookie()[0]!.split(';')[0]!;
    const logout = await call('/auth/logout', { method: 'POST', cookie: newCookie });
    expect(logout.response.status).toBe(200);
    expect((await call('/auth/me', { cookie: newCookie })).response.status).toBe(401);
  });

  it('isolates tenants, enforces role changes, accepts invitations once, and transfers ownership', async () => {
    const owner = await createAccount('org-owner');
    const invited = await createAccount('multi-org');
    const viewer = await createAccount('viewer');
    const ownerOrg = await call('/organizations', {
      method: 'POST',
      cookie: owner.cookie,
      body: { name: 'Owner Workspace' },
    });
    const secondOrg = await call('/organizations', {
      method: 'POST',
      cookie: invited.cookie,
      body: { name: 'Second Workspace' },
    });
    const ownerId = (ownerOrg.payload.organization as { id: string }).id;
    const secondId = (secondOrg.payload.organization as { id: string }).id;

    const invite = await createInvite(owner.cookie, ownerId, invited.email, 'AGENT');
    expect(invite.response.status).toBe(201);
    const inviteMail = await latestEmail(
      'Invitation to join Owner Workspace on HelpFlow',
      invited.email,
    );
    const inviteUrl = new URL(inviteMail.text.match(/https?:\/\/\S+/)?.[0] ?? '');
    const inviteToken = new URLSearchParams(inviteUrl.hash.slice(1)).get('token')!;
    const accepted = await call('/invitations/accept', {
      method: 'POST',
      cookie: invited.cookie,
      body: { token: inviteToken },
    });
    expect(accepted.response.status).toBe(201);
    expect(
      (await call(`/organizations/${ownerId}/members`, { cookie: invited.cookie })).response.status,
    ).toBe(403);
    expect(
      (await call(`/organizations/${secondId}/members`, { cookie: owner.cookie })).response.status,
    ).toBe(404);
    expect(
      (
        await call('/invitations/accept', {
          method: 'POST',
          cookie: invited.cookie,
          body: { token: inviteToken },
        })
      ).response.status,
    ).toBe(404);

    const transfer = await call(`/organizations/${ownerId}/ownership-transfer`, {
      method: 'POST',
      cookie: owner.cookie,
      body: {
        userId:
          (accepted.payload as { userId?: string }).userId ??
          (await prisma.user.findUnique({ where: { email: invited.email }, select: { id: true } }))
            ?.id,
      },
    });
    expect(transfer.response.status).toBe(201);
    const ownerMemberships = await call('/organizations', { cookie: owner.cookie });
    expect(
      (ownerMemberships.payload.organizations as Array<{ id: string; role: string }>).find(
        (item) => item.id === ownerId,
      )?.role,
    ).toBe('ADMIN');
    const deniedPromotion = await createInvite(
      owner.cookie,
      ownerId,
      'supervisor@example.test',
      'SUPERVISOR',
    );
    expect(deniedPromotion.response.status).toBe(403);

    const viewerInvite = await createInvite(owner.cookie, ownerId, viewer.email, 'VIEWER');
    expect(viewerInvite.response.status).toBe(201);
    const viewerMail = await latestEmail(
      'Invitation to join Owner Workspace on HelpFlow',
      viewer.email,
    );
    const viewerUrl = new URL(viewerMail.text.match(/https?:\/\/\S+/)?.[0] ?? '');
    const viewerToken = new URLSearchParams(viewerUrl.hash.slice(1)).get('token')!;
    expect(
      (
        await call('/invitations/accept', {
          method: 'POST',
          cookie: viewer.cookie,
          body: { token: viewerToken },
        })
      ).response.status,
    ).toBe(201);
    expect(
      (await call(`/organizations/${ownerId}/members`, { cookie: viewer.cookie })).response.status,
    ).toBe(200);
    expect(
      (
        await call(`/organizations/${ownerId}`, {
          method: 'PATCH',
          cookie: viewer.cookie,
          body: { name: 'forbidden' },
        })
      ).response.status,
    ).toBe(403);
  });

  it('declines, revokes, and expires invitations', async () => {
    const account = await createAccount('invitation-target');
    const owner = await createAccount('invitation-owner');
    const orgResponse = await call('/organizations', {
      method: 'POST',
      cookie: owner.cookie,
      body: { name: 'Invitation Workspace' },
    });
    const organizationId = (orgResponse.payload.organization as { id: string }).id;

    const declined = await createInvite(owner.cookie, organizationId, account.email, 'AGENT');
    expect(declined.response.status).toBe(201);
    const firstMail = await latestEmail(
      'Invitation to join Invitation Workspace on HelpFlow',
      account.email,
    );
    const firstToken = new URLSearchParams(
      new URL(firstMail.text.match(/https?:\/\/\S+/)?.[0] ?? '').hash.slice(1),
    ).get('token')!;
    expect(
      (
        await call('/invitations/reject', {
          method: 'POST',
          cookie: account.cookie,
          body: { token: firstToken },
        })
      ).response.status,
    ).toBe(201);
    expect(
      (
        await call('/invitations/accept', {
          method: 'POST',
          cookie: account.cookie,
          body: { token: firstToken },
        })
      ).response.status,
    ).toBe(404);

    const revoked = await createInvite(owner.cookie, organizationId, account.email, 'VIEWER');
    const revokedId = (revoked.payload.invitation as { id: string }).id;
    expect(
      (
        await call(`/organizations/${organizationId}/invitations/${revokedId}`, {
          method: 'DELETE',
          cookie: owner.cookie,
        })
      ).response.status,
    ).toBe(200);
    const revokedMail = await latestEmail(
      'Invitation to join Invitation Workspace on HelpFlow',
      account.email,
    );
    const revokedToken = new URLSearchParams(
      new URL(revokedMail.text.match(/https?:\/\/\S+/)?.[0] ?? '').hash.slice(1),
    ).get('token')!;
    expect(
      (
        await call('/invitations/accept', {
          method: 'POST',
          cookie: account.cookie,
          body: { token: revokedToken },
        })
      ).response.status,
    ).toBe(404);

    const expiringUser = await createAccount('expiration-target');
    const expiring = await createInvite(owner.cookie, organizationId, expiringUser.email, 'VIEWER');
    const expiringId = (expiring.payload.invitation as { id: string }).id;
    await prisma.invitation.update({
      where: { id: expiringId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const expiringMail = await latestEmail(
      'Invitation to join Invitation Workspace on HelpFlow',
      expiringUser.email,
    );
    const expiringToken = new URLSearchParams(
      new URL(expiringMail.text.match(/https?:\/\/\S+/)?.[0] ?? '').hash.slice(1),
    ).get('token')!;
    expect(
      (
        await call('/invitations/accept', {
          method: 'POST',
          cookie: expiringUser.cookie,
          body: { token: expiringToken },
        })
      ).response.status,
    ).toBe(404);
  });

  it('scopes dev email preview to the session cookie, completes verify/login, and returns 404 in production', async () => {
    const suffix = randomUUID();
    const userA = `dev-preview-a-${suffix}@example.com`;
    const userB = `dev-preview-b-${suffix}@example.com`;
    const password = 'correct horse battery staple 2030';

    const regA = await call('/auth/register', {
      method: 'POST',
      body: { email: userA, name: 'Dev Preview A', password },
    });
    expect(regA.response.status).toBe(201);
    expect(regA.payload).toEqual({
      message: 'If registration can proceed, a verification email has been sent.',
    });
    const setCookieA = regA.response.headers.get('set-cookie') ?? '';
    expect(setCookieA).toContain('helpflow_dev_inbox=');
    expect(setCookieA).toContain('HttpOnly');
    const devInboxCookieA = setCookieA.split(';')[0]!;

    const regB = await call('/auth/register', {
      method: 'POST',
      body: { email: userB, name: 'Dev Preview B', password },
    });
    expect(regB.response.status).toBe(201);

    const unscoped = await call('/auth/dev-emails');
    expect(unscoped.response.status).toBe(200);
    expect(unscoped.payload).toEqual({ enabled: true, email: null, emails: [] });

    const scopedA = await call('/auth/dev-emails', { cookie: devInboxCookieA });
    expect(scopedA.response.status).toBe(200);
    const emailsA = (
      scopedA.payload as { email: string; emails: Array<{ to: string; actionUrl: string }> }
    ).emails;
    expect(emailsA.length).toBeGreaterThanOrEqual(1);
    expect(emailsA.every((item) => item.to === userA)).toBe(true);
    const actionUrl = new URL(emailsA[0]!.actionUrl);
    const params = new URLSearchParams(actionUrl.hash.slice(1));
    expect(params.get('email')).toBe(userA);
    const token = params.get('token')!;
    expect(token.length).toBeGreaterThan(20);

    const verified = await call('/auth/verify-email', {
      method: 'POST',
      body: { email: userA, token },
    });
    expect(verified.response.status).toBe(200);

    const signedIn = await call('/auth/login', {
      method: 'POST',
      body: { email: userA, password },
    });
    expect(signedIn.response.status).toBe(200);
    expect((signedIn.payload.user as { email: string }).email).toBe(userA);

    const previousNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const prodAttempt = await call('/auth/dev-emails', { cookie: devInboxCookieA });
      expect(prodAttempt.response.status).toBe(404);
    } finally {
      process.env.NODE_ENV = previousNodeEnv;
    }
  });

  it('delivers Agent, Supervisor, and Viewer invitations for Tech Support BD with recipient-isolated preview and role enforcement', async () => {
    const owner = await createAccount('tech-support-bd-owner');
    const orgRes = await call('/organizations', {
      method: 'POST',
      cookie: owner.cookie,
      body: { name: 'Tech Support BD' },
    });
    expect(orgRes.response.status).toBe(201);
    const organizationId = (orgRes.payload.organization as { id: string }).id;

    const agent = await createAccount('bd-agent');
    const supervisor = await createAccount('bd-supervisor');
    const viewer = await createAccount('bd-viewer');

    const rolesToInvite = [
      { account: agent, role: 'AGENT', label: 'Agent' },
      { account: supervisor, role: 'SUPERVISOR', label: 'Supervisor' },
      { account: viewer, role: 'VIEWER', label: 'Viewer' },
    ] as const;

    for (const target of rolesToInvite) {
      const inviteRes = await call(`/organizations/${organizationId}/invitations`, {
        method: 'POST',
        cookie: owner.cookie,
        body: { email: target.account.email, role: target.role },
      });
      expect(inviteRes.response.status).toBe(201);
      expect(inviteRes.payload.invitation).toMatchObject({
        email: target.account.email,
        role: target.role,
      });

      const preview = await call('/auth/dev-emails', { cookie: target.account.cookie });
      expect(preview.response.status).toBe(200);
      const previewEmails = (
        preview.payload as {
          email: string;
          emails: Array<{ to: string; subject: string; text: string; actionUrl: string | null }>;
        }
      ).emails;
      expect(previewEmails.every((item) => item.to === target.account.email)).toBe(true);
      const inviteMail = previewEmails.find((item) =>
        item.subject.includes('Invitation to join Tech Support BD on HelpFlow'),
      );
      expect(inviteMail).toBeDefined();
      expect(inviteMail!.text).toContain(`as ${target.label}`);
      expect(inviteMail!.text).toContain('7 days');
      expect(inviteMail!.actionUrl).toContain('/invitations/accept#token=');

      const token = new URLSearchParams(new URL(inviteMail!.actionUrl!).hash.slice(1)).get(
        'token',
      )!;

      // Cross-account acceptance must be denied
      const wrongRecipient = target.account === agent ? supervisor : agent;
      const crossAccept = await call('/invitations/accept', {
        method: 'POST',
        cookie: wrongRecipient.cookie,
        body: { token },
      });
      expect(crossAccept.response.status).toBe(403);

      // Intended recipient accepts
      const acceptRes = await call('/invitations/accept', {
        method: 'POST',
        cookie: target.account.cookie,
        body: { token },
      });
      expect(acceptRes.response.status).toBe(201);
      expect(acceptRes.payload).toEqual({ organizationId, role: target.role });

      // Reusing accepted token must fail
      const reuseRes = await call('/invitations/accept', {
        method: 'POST',
        cookie: target.account.cookie,
        body: { token },
      });
      expect(reuseRes.response.status).toBe(404);
    }

    // Duplicate/existing member/invalid email checks
    const existingMemberInvite = await call(`/organizations/${organizationId}/invitations`, {
      method: 'POST',
      cookie: owner.cookie,
      body: { email: agent.email, role: 'AGENT' },
    });
    expect(existingMemberInvite.response.status).toBe(409);

    const pendingEmail = `pending-${randomUUID()}@example.com`;
    const firstPending = await call(`/organizations/${organizationId}/invitations`, {
      method: 'POST',
      cookie: owner.cookie,
      body: { email: pendingEmail, role: 'AGENT' },
    });
    expect(firstPending.response.status).toBe(201);
    const duplicatePending = await call(`/organizations/${organizationId}/invitations`, {
      method: 'POST',
      cookie: owner.cookie,
      body: { email: pendingEmail, role: 'AGENT' },
    });
    expect(duplicatePending.response.status).toBe(409);

    const invalidEmail = await call(`/organizations/${organizationId}/invitations`, {
      method: 'POST',
      cookie: owner.cookie,
      body: { email: 'not-an-email', role: 'AGENT' },
    });
    expect(invalidEmail.response.status).toBe(400);

    // Role permission enforcement on Tech Support BD
    const agentInviteAttempt = await call(`/organizations/${organizationId}/invitations`, {
      method: 'POST',
      cookie: agent.cookie,
      body: { email: 'blocked@example.com', role: 'VIEWER' },
    });
    expect(agentInviteAttempt.response.status).toBe(403);

    const supervisorInviteAttempt = await call(`/organizations/${organizationId}/invitations`, {
      method: 'POST',
      cookie: supervisor.cookie,
      body: { email: 'blocked2@example.com', role: 'VIEWER' },
    });
    expect(supervisorInviteAttempt.response.status).toBe(403);

    const viewerMembersRead = await call(`/organizations/${organizationId}/members`, {
      cookie: viewer.cookie,
    });
    expect(viewerMembersRead.response.status).toBe(200);

    const viewerCreateTicketAttempt = await call(`/organizations/${organizationId}/tickets`, {
      method: 'POST',
      cookie: viewer.cookie,
      body: { title: 'Viewer cannot create', description: 'Should fail', customerId: randomUUID() },
    });
    expect(viewerCreateTicketAttempt.response.status).toBe(403);
  });
});
