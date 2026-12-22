import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { io, type Socket } from 'socket.io-client';
import { OrganizationRole } from '../src/generated/prisma/enums';
import { hashSecret } from '../src/auth/security';
import { PrismaService } from '../src/database/prisma.service';
import { TicketsService } from '../src/tickets/tickets.service';

const enabled = process.env.HF_RUN_DATABASE_INTEGRATION === '1';
const origin = 'http://localhost:3000';

describe.runIf(enabled)('authenticated ticket realtime integration', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tickets: TicketsService;
  let baseUrl: string;
  let organizationId: string | undefined;
  const userIds: string[] = [];
  const sockets: Socket[] = [];

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.WEB_ORIGIN = origin;
    const [{ NestFactory }, { AppModule }] = await Promise.all([
      import('@nestjs/core'),
      import('../src/app.module'),
    ]);
    app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
    await app.listen(0, '127.0.0.1');
    const address = app.getHttpServer().address();
    if (!address || typeof address === 'string') throw new Error('Test API did not bind a port.');
    baseUrl = `http://127.0.0.1:${address.port}`;
    prisma = app.get(PrismaService);
    tickets = app.get(TicketsService);
  });

  afterAll(async () => {
    for (const socket of sockets) socket.disconnect();
    if (organizationId) {
      await prisma.organization.deleteMany({ where: { id: organizationId } });
    }
    if (userIds.length) await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    if (app) await app.close();
  });

  it('authenticates sessions, scopes rooms, and broadcasts only persisted replies', async () => {
    const suffix = randomUUID();
    const organization = await prisma.organization.create({
      data: { name: `Realtime integration ${suffix}`, slug: `realtime-${suffix}` },
    });
    organizationId = organization.id;
    const staff = await prisma.user.create({
      data: {
        email: `realtime-staff-${suffix}@example.test`,
        name: 'Realtime staff',
        passwordHash: 'integration-only-not-used-for-login',
        emailVerifiedAt: new Date(),
      },
    });
    const customerUser = await prisma.user.create({
      data: {
        email: `realtime-customer-${suffix}@example.test`,
        name: 'Realtime customer',
        passwordHash: 'integration-only-not-used-for-login',
        emailVerifiedAt: new Date(),
      },
    });
    userIds.push(staff.id, customerUser.id);
    await prisma.membership.createMany({
      data: [
        { organizationId, userId: staff.id, role: OrganizationRole.ADMIN },
        { organizationId, userId: customerUser.id, role: OrganizationRole.CUSTOMER },
      ],
    });
    const customer = await prisma.customer.create({
      data: {
        organizationId,
        accountUserId: customerUser.id,
        name: 'Realtime customer',
      },
    });
    const ticket = await prisma.ticket.create({
      data: {
        organizationId,
        customerId: customer.id,
        title: 'Realtime integration ticket',
        description: 'Temporary local integration fixture.',
      },
    });
    const sessions = await Promise.all(
      [staff, customerUser].map(async (user) => {
        const token = randomBytes(32).toString('base64url');
        await prisma.session.create({
          data: {
            userId: user.id,
            tokenHash: hashSecret(token),
            expiresAt: new Date(Date.now() + 60_000),
          },
        });
        return token;
      }),
    );

    const connect = (token: string, socketOrigin = origin) =>
      new Promise<Socket>((resolve, reject) => {
        const socket = io(baseUrl, {
          transports: ['websocket'],
          reconnection: false,
          extraHeaders: {
            origin: socketOrigin,
            cookie: `helpflow_session=${encodeURIComponent(token)}`,
          },
        });
        const timer = setTimeout(() => {
          socket.disconnect();
          reject(new Error('Socket connection timed out.'));
        }, 5000);
        socket.once('connect', () => {
          clearTimeout(timer);
          sockets.push(socket);
          resolve(socket);
        });
        socket.once('connect_error', (error) => {
          clearTimeout(timer);
          socket.disconnect();
          reject(error);
        });
      });
    const join = (socket: Socket, targetOrganizationId: string, targetTicketId: string) =>
      new Promise<{ ok: boolean }>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Socket room join timed out.')), 3000);
        socket.emit(
          'ticket:join',
          { organizationId: targetOrganizationId, ticketId: targetTicketId },
          (result: { ok: boolean }) => {
            clearTimeout(timer);
            resolve(result);
          },
        );
      });

    const staffSocket = await connect(sessions[0]!);
    const customerSocket = await connect(sessions[1]!);
    await expect(connect(sessions[0]!, 'https://unapproved.example.test')).rejects.toThrow();
    await expect(join(staffSocket, organizationId, ticket.id)).resolves.toEqual({ ok: true });
    await expect(join(customerSocket, organizationId, ticket.id)).resolves.toEqual({ ok: true });
    await expect(join(staffSocket, randomUUID(), ticket.id)).resolves.toMatchObject({ ok: false });

    const staffEvent = new Promise<{ replyId: string; visibility: string }>((resolve) => {
      staffSocket.once('ticket:reply-created', resolve);
    });
    const customerEvent = new Promise<{ replyId: string; visibility: string }>((resolve) => {
      customerSocket.once('ticket:reply-created', resolve);
    });
    await tickets.reply(organizationId, staff.id, OrganizationRole.ADMIN, ticket.id, {
      body: 'Live public reply',
      visibility: 'PUBLIC',
      clientMessageId: randomUUID(),
    });
    const [staffReply, customerReply] = await Promise.all([staffEvent, customerEvent]);
    const persisted = await prisma.ticketReply.findUnique({ where: { id: staffReply.replyId } });
    expect(persisted).toMatchObject({ ticketId: ticket.id, visibility: 'PUBLIC' });
    expect(customerReply).toEqual(staffReply);

    let customerReceivedInternal = false;
    customerSocket.once('ticket:reply-created', () => {
      customerReceivedInternal = true;
    });
    const staffInternalEvent = new Promise<{ replyId: string; visibility: string }>((resolve) => {
      staffSocket.once('ticket:reply-created', resolve);
    });
    await tickets.reply(organizationId, staff.id, OrganizationRole.ADMIN, ticket.id, {
      body: 'Private staff note',
      visibility: 'INTERNAL',
      clientMessageId: randomUUID(),
    });
    const internalReply = await staffInternalEvent;
    expect(internalReply.visibility).toBe('INTERNAL');
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(customerReceivedInternal).toBe(false);
  });
});
