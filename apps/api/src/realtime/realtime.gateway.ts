import {
  ConnectedSocket,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  Ack,
  MessageBody,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { PrismaService } from '../database/prisma.service';
import { RedisService } from '../redis/redis.service';
import { hashSecret } from '../auth/security';
import { SESSION_COOKIE } from '../auth/auth.guard';
import { OrganizationRole } from '../generated/prisma/enums';

type AuthenticatedSocket = Socket & {
  data: {
    userId?: string;
    sessionId?: string;
    expiresAt?: number;
    expiryTimer?: NodeJS.Timeout;
    sessionCheckTimer?: NodeJS.Timeout;
    widgetSession?: {
      organizationId: string;
      domainId: string;
      anonymousId: string;
      origin: string;
    };
    widgetTokenHash?: string;
  };
};

type JoinTicketPayload = { organizationId: string; ticketId: string };
type JoinTicketAck = (result: { ok: true } | { ok: false; message: string }) => void;

function room(organizationId: string, ticketId: string, audience: 'staff' | 'customer') {
  return `ticket:${organizationId}:${ticketId}:${audience}`;
}

@WebSocketGateway({
  cors: {
    origin: (origin, callback) => callback(null, Boolean(origin)),
    credentials: true,
  },
  maxHttpBufferSize: 16_384,
})
export class RealtimeGateway implements OnGatewayInit, OnGatewayDisconnect {
  @WebSocketServer() private server?: Server;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  afterInit(server: Server) {
    server.use((socket: AuthenticatedSocket, next) => {
      void this.authenticate(socket).then(
        () => next(),
        () => next(new Error('Authentication required.')),
      );
    });
  }

  handleDisconnect(socket: AuthenticatedSocket) {
    if (socket.data.expiryTimer) clearTimeout(socket.data.expiryTimer);
    if (socket.data.sessionCheckTimer) clearInterval(socket.data.sessionCheckTimer);
  }

  @SubscribeMessage('ticket:join')
  async joinTicket(
    @ConnectedSocket() socket: AuthenticatedSocket,
    @MessageBody() payload: JoinTicketPayload,
    @Ack() acknowledge: JoinTicketAck,
  ) {
    try {
      if (
        !payload ||
        !/^[0-9a-f-]{36}$/i.test(payload.organizationId) ||
        !/^[0-9a-f-]{36}$/i.test(payload.ticketId) ||
        (!socket.data.userId && !socket.data.widgetSession)
      ) {
        acknowledge({ ok: false, message: 'Ticket is unavailable.' });
        return;
      }

      if (socket.data.widgetSession) {
        const session = socket.data.widgetSession;
        if (session.organizationId !== payload.organizationId) {
          acknowledge({ ok: false, message: 'Ticket is unavailable.' });
          return;
        }
        const identity = await this.prisma.customerIdentityLink.findFirst({
          where: { organizationId: session.organizationId, anonymousId: session.anonymousId },
          select: { customerId: true },
        });
        const ticket = identity
          ? await this.prisma.ticket.findFirst({
              where: {
                id: payload.ticketId,
                organizationId: session.organizationId,
                customerId: identity.customerId,
              },
              select: { id: true },
            })
          : null;
        if (!ticket) {
          acknowledge({ ok: false, message: 'Ticket is unavailable.' });
          return;
        }
        await socket.join(room(payload.organizationId, payload.ticketId, 'customer'));
        acknowledge({ ok: true });
        return;
      }
      const membership = await this.prisma.membership.findUnique({
        where: {
          organizationId_userId: {
            organizationId: payload.organizationId,
            userId: socket.data.userId,
          },
        },
        select: { role: true },
      });
      if (!membership) {
        acknowledge({ ok: false, message: 'Ticket is unavailable.' });
        return;
      }

      const ticket = await this.prisma.ticket.findFirst({
        where: {
          id: payload.ticketId,
          organizationId: payload.organizationId,
          ...(membership.role === OrganizationRole.CUSTOMER
            ? { customer: { is: { accountUserId: socket.data.userId } } }
            : {}),
          ...(membership.role === OrganizationRole.AGENT ||
          membership.role === OrganizationRole.SUPERVISOR
            ? { assignee: { is: { userId: socket.data.userId } } }
            : {}),
        },
        select: { id: true },
      });
      if (!ticket) {
        acknowledge({ ok: false, message: 'Ticket is unavailable.' });
        return;
      }

      const audience = membership.role === OrganizationRole.CUSTOMER ? 'customer' : 'staff';
      await socket.join(room(payload.organizationId, payload.ticketId, audience));
      acknowledge({ ok: true });
    } catch {
      acknowledge({ ok: false, message: 'Ticket is unavailable.' });
    }
  }

  publishReply(
    organizationId: string,
    ticketId: string,
    reply: { id: string; visibility: 'PUBLIC' | 'INTERNAL'; createdAt: Date },
  ) {
    if (!this.server) return;
    const data = {
      organizationId,
      ticketId,
      replyId: reply.id,
      visibility: reply.visibility,
      createdAt: reply.createdAt.toISOString(),
    };
    this.server.to(room(organizationId, ticketId, 'staff')).emit('ticket:reply-created', data);
    if (reply.visibility === 'PUBLIC') {
      this.server.to(room(organizationId, ticketId, 'customer')).emit('ticket:reply-created', data);
    }
  }

  private async authenticate(socket: AuthenticatedSocket) {
    const origin = socket.handshake.headers.origin;
    if (!origin) throw new Error('Origin denied.');
    if (origin !== process.env.WEB_ORIGIN) {
      const token = socket.handshake.auth?.token;
      if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{40,60}$/.test(token))
        throw new Error('Origin denied.');
      const sessionData = await this.redis.getValue(`widget:session:${hashSecret(token)}`);
      if (!sessionData) throw new Error('Widget session expired.');
      const session = JSON.parse(sessionData) as AuthenticatedSocket['data']['widgetSession'];
      if (!session || session.origin !== origin) throw new Error('Widget origin mismatch.');
      const domain = await this.prisma.organizationDomain.findFirst({
        where: {
          id: session.domainId,
          organizationId: session.organizationId,
          domain: new URL(origin).hostname.toLowerCase(),
          verifiedAt: { not: null },
          organization: { is: { deletedAt: null } },
        },
        select: { id: true },
      });
      if (!domain) throw new Error('Widget domain is no longer verified.');
      const address = socket.handshake.address;
      if (!(await this.redis.consumeRateLimit(`realtime:connect:${address}`, 30, 60)))
        throw new Error('Connection rate limit exceeded.');
      socket.data.widgetSession = session;
      socket.data.widgetTokenHash = hashSecret(token);
      socket.data.expiryTimer = setTimeout(
        () => socket.disconnect(true),
        WIDGET_SOCKET_LIFETIME_MS,
      );
      socket.data.expiryTimer.unref();
      socket.data.sessionCheckTimer = setInterval(() => {
        void this.redis
          .getValue(`widget:session:${socket.data.widgetTokenHash}`)
          .then(async (activeSession) => {
            if (!activeSession) return socket.disconnect(true);
            const activeDomain = await this.prisma.organizationDomain.findFirst({
              where: {
                id: session.domainId,
                organizationId: session.organizationId,
                domain: new URL(origin).hostname.toLowerCase(),
                verifiedAt: { not: null },
                organization: { is: { deletedAt: null } },
              },
              select: { id: true },
            });
            if (!activeDomain) socket.disconnect(true);
          })
          .catch(() => socket.disconnect(true));
      }, 30_000);
      socket.data.sessionCheckTimer.unref();
      return;
    }
    const encodedToken = socket.handshake.headers.cookie
      ?.split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${SESSION_COOKIE}=`))
      ?.slice(SESSION_COOKIE.length + 1);
    if (!encodedToken) throw new Error('Session missing.');

    let token: string;
    try {
      token = decodeURIComponent(encodedToken);
    } catch {
      throw new Error('Session invalid.');
    }
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: hashSecret(token) },
      select: {
        id: true,
        expiresAt: true,
        revokedAt: true,
        user: { select: { id: true, status: true } },
      },
    });
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= new Date() ||
      session.user.status !== 'ACTIVE'
    ) {
      throw new Error('Session invalid.');
    }
    const address = socket.handshake.address;
    if (!(await this.redis.consumeRateLimit(`realtime:connect:${address}`, 30, 60))) {
      throw new Error('Connection rate limit exceeded.');
    }

    socket.data.userId = session.user.id;
    socket.data.sessionId = session.id;
    socket.data.expiresAt = session.expiresAt.getTime();
    socket.data.expiryTimer = setTimeout(
      () => socket.disconnect(true),
      Math.max(0, session.expiresAt.getTime() - Date.now()),
    );
    socket.data.sessionCheckTimer = setInterval(() => {
      void this.prisma.session
        .findUnique({
          where: { id: session.id },
          select: { expiresAt: true, revokedAt: true, user: { select: { status: true } } },
        })
        .then((active) => {
          if (
            !active ||
            active.revokedAt ||
            active.expiresAt <= new Date() ||
            active.user.status !== 'ACTIVE'
          ) {
            socket.disconnect(true);
          }
        })
        .catch(() => socket.disconnect(true));
    }, 30_000);
    socket.data.expiryTimer.unref();
    socket.data.sessionCheckTimer.unref();
  }
}

const WIDGET_SOCKET_LIFETIME_MS = 30 * 60 * 1000;
