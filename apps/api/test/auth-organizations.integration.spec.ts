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
    options: { method?: string; body?: unknown; cookie?: string } = {},
  ) {
    const response = await fetch(`${baseUrl}/api/v1${path}`, {
      method: options.method ?? 'GET',
      headers: {
        'x-forwarded-for': clientAddress,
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
    const email = `hf-${label}-${randomUUID()}@example.test`;
    const registration = await call('/auth/register', {
      method: 'POST',
      body: { email, name: label, password },
    });
    expect(registration.response.status).toBe(201);
    const verification = await latestEmail('Verify your HelpFlow email', email);
    const verifyUrl = new URL(verification.text.match(/https?:\/\/\S+/)?.[0] ?? '');
    const verifyData = new URLSearchParams(verifyUrl.hash.slice(1));
    const verified = await call('/auth/verify-email', {
      method: 'POST',
      body: { email: verifyData.get('email'), token: verifyData.get('token') },
    });
    expect(verified.response.status).toBe(200);
    const login = await call('/auth/login', { method: 'POST', body: { email, password } });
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
});
