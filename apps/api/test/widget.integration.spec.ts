import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { io } from 'socket.io-client';
import { PrismaService } from '../src/database/prisma.service';
import { RealtimeGateway } from '../src/realtime/realtime.gateway';

const enabled = process.env.HF_RUN_DATABASE_INTEGRATION === '1';

describe.runIf(enabled)('anonymous website widget integration', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let baseUrl: string;
  let organizationId: string | undefined;
  let domainId: string | undefined;
  let origin: string;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.WEB_ORIGIN = 'http://localhost:3000';
    const [nest, api, setup, config, database] = await Promise.all([
      import('@nestjs/core'),
      import('../src/app.module'),
      import('../src/configure-application'),
      import('../src/config/environment'),
      import('../src/database/prisma.service'),
    ]);
    app = await nest.NestFactory.create(api.AppModule, { logger: false, abortOnError: false });
    prisma = app.get(database.PrismaService);
    setup.configureApplication(app, config.parseApiEnvironment(process.env), prisma);
    await app.listen(0, '127.0.0.1');
    const address = app.getHttpServer().address();
    if (!address || typeof address === 'string') throw new Error('Test API did not bind a port.');
    baseUrl = `http://127.0.0.1:${address.port}`;

    const suffix = randomUUID();
    const organization = await prisma.organization.create({
      data: { name: `Widget integration ${suffix}`, slug: `widget-${suffix}` },
    });
    organizationId = organization.id;
    const host = `widget-${suffix}.example.com`;
    origin = `https://${host}`;
    const domain = await prisma.organizationDomain.create({
      data: {
        organizationId,
        domain: host,
        verificationHash: 'a'.repeat(64),
        verifiedAt: new Date(),
      },
    });
    domainId = domain.id;
  });

  afterAll(async () => {
    if (organizationId) await prisma.organization.deleteMany({ where: { id: organizationId } });
    if (app) await app.close();
  });

  it('creates expiring origin-bound sessions and persists tenant-scoped public widget conversations', async () => {
    const organization = await prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
    });
    const denied = await fetch(`${baseUrl}/api/v1/widget/${organization.slug}/session`, {
      method: 'POST',
      headers: { origin: 'https://unverified.example.com' },
    });
    expect(denied.status).toBe(403);
    const sessionResponse = await fetch(`${baseUrl}/api/v1/widget/${organization.slug}/session`, {
      method: 'POST',
      headers: { origin },
    });
    expect(sessionResponse.status).toBe(201);
    const session = (await sessionResponse.json()) as {
      token: string;
      expiresIn: number;
      anonymousId: string;
      identityLinkingEnabled: boolean;
    };
    expect(session.token).toMatch(/^[A-Za-z0-9_-]{40,60}$/);
    expect(session.expiresIn).toBe(1800);
    expect(session.identityLinkingEnabled).toBe(false);
    const badOrigin = await fetch(`${baseUrl}/api/v1/widget/session/tickets`, {
      method: 'POST',
      headers: {
        origin: 'https://another.example.com',
        authorization: `Bearer ${session.token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        title: 'Cannot access',
        message: 'Origin must be bound to the session.',
      }),
    });
    expect(badOrigin.status).toBe(403);

    const created = await fetch(`${baseUrl}/api/v1/widget/session/tickets`, {
      method: 'POST',
      headers: {
        origin,
        authorization: `Bearer ${session.token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ title: 'Widget question', message: 'Need help with a real issue.' }),
    });
    expect(created.status).toBe(201);
    const { ticketId } = (await created.json()) as { ticketId: string };
    const identity = await prisma.customerIdentityLink.findUnique({
      where: {
        organizationId_anonymousId: {
          organizationId: organization.id,
          anonymousId: session.anonymousId,
        },
      },
    });
    expect(identity).not.toBeNull();
    const initialReplies = await fetch(
      `${baseUrl}/api/v1/widget/session/tickets/${ticketId}/replies`,
      {
        headers: { origin, authorization: `Bearer ${session.token}` },
      },
    );
    expect(initialReplies.status).toBe(200);
    expect(await initialReplies.json()).toMatchObject({
      replies: [{ body: 'Need help with a real issue.' }],
    });

    const replyResponse = await fetch(
      `${baseUrl}/api/v1/widget/session/tickets/${ticketId}/replies`,
      {
        method: 'POST',
        headers: {
          origin,
          authorization: `Bearer ${session.token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ message: 'Here is more detail.' }),
      },
    );
    expect(replyResponse.status).toBe(201);
    const reply = await prisma.ticketReply.findFirst({
      where: { ticketId, body: 'Here is more detail.' },
    });
    expect(reply).toMatchObject({ visibility: 'PUBLIC', authorUserId: null });

    const widgetSocket = io(baseUrl, {
      transports: ['websocket'],
      extraHeaders: { origin },
      auth: { token: session.token },
    });
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Widget socket connect timeout')), 5000);
        widgetSocket.once('connect', () => {
          clearTimeout(timer);
          resolve();
        });
        widgetSocket.once('connect_error', (err) => {
          clearTimeout(timer);
          reject(err);
        });
      });
      const joined = await new Promise<{ ok: boolean }>((resolve) => {
        widgetSocket.emit(
          'ticket:join',
          { organizationId: organization.id, ticketId },
          (ack: { ok: boolean }) => resolve(ack),
        );
      });
      expect(joined).toEqual({ ok: true });

      const gateway = app.get(RealtimeGateway);
      const events: Array<{ replyId: string; visibility: string }> = [];
      widgetSocket.on('ticket:reply-created', (event: { replyId: string; visibility: string }) => {
        events.push(event);
      });
      gateway.publishReply(organization.id, ticketId, {
        id: 'internal-note-id',
        visibility: 'INTERNAL',
        createdAt: new Date(),
      });
      gateway.publishReply(organization.id, ticketId, {
        id: 'public-reply-id',
        visibility: 'PUBLIC',
        createdAt: new Date(),
      });
      await new Promise((resolve) => setTimeout(resolve, 150));
      expect(events).toEqual([
        expect.objectContaining({ replyId: 'public-reply-id', visibility: 'PUBLIC' }),
      ]);
    } finally {
      widgetSocket.disconnect();
    }

    await prisma.organization.update({
      where: { id: organization.id },
      data: { widgetIdentityLinkingEnabled: true },
    });
    const linkedSessionResponse = await fetch(
      `${baseUrl}/api/v1/widget/${organization.slug}/session`,
      {
        method: 'POST',
        headers: { origin, 'content-type': 'application/json' },
        body: JSON.stringify({ anonymousId: session.anonymousId }),
      },
    );
    const linkedSession = (await linkedSessionResponse.json()) as {
      anonymousId: string;
      identityLinkingEnabled: boolean;
    };
    expect(linkedSessionResponse.status).toBe(201);
    expect(linkedSession).toEqual({
      token: expect.any(String),
      expiresIn: 1800,
      anonymousId: session.anonymousId,
      organizationId: organization.id,
      identityLinkingEnabled: true,
    });

    await prisma.organizationDomain.update({ where: { id: domainId }, data: { verifiedAt: null } });
    const revoked = await fetch(`${baseUrl}/api/v1/widget/session/tickets`, {
      headers: { origin, authorization: `Bearer ${session.token}` },
    });
    expect(revoked.status).toBe(403);
  });
});
