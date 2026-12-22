import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { createSecret, hashSecret } from '../auth/security';
import { PrismaService } from '../database/prisma.service';
import { RedisService } from '../redis/redis.service';
import { ConversationSource, ReplyVisibility, TicketEventType } from '../generated/prisma/enums';
import { AutomationService } from '../automation/automation.service';
import { SlaService } from '../sla/sla.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import type { CreateWidgetReplyDto, CreateWidgetTicketDto } from './widget.dto';

const WIDGET_SESSION_SECONDS = 30 * 60;
type WidgetSession = {
  organizationId: string;
  domainId: string;
  anonymousId: string;
  origin: string;
};

function normalizedOrigin(value: string | undefined) {
  if (!value) throw new ForbiddenException('A verified widget origin is required.');
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ForbiddenException('A verified widget origin is required.');
  }
  if (
    url.origin !== value ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw new ForbiddenException('A verified widget origin is required.');
  if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:')
    throw new ForbiddenException('Widget origins must use HTTPS.');
  return { origin: url.origin, hostname: url.hostname.toLowerCase() };
}

@Injectable()
export class WidgetService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly automation: AutomationService,
    private readonly sla: SlaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async isVerifiedOrigin(organizationSlug: string, value: string | undefined) {
    const origin = normalizedOrigin(value);
    const domain = await this.prisma.organizationDomain.findFirst({
      where: {
        domain: origin.hostname,
        verifiedAt: { not: null },
        organization: { is: { slug: organizationSlug, deletedAt: null } },
      },
      select: { id: true, organizationId: true },
    });
    return domain ? { ...domain, origin: origin.origin } : null;
  }

  async createSession(
    organizationSlug: string,
    originInput: string | undefined,
    ip: string,
    requestedAnonymousId?: string,
  ) {
    const domain = await this.isVerifiedOrigin(organizationSlug, originInput);
    if (!domain) throw new ForbiddenException('This website is not verified for HelpFlow chat.');
    if (
      !(await this.redis.consumeRateLimit(`widget:session:${domain.organizationId}:${ip}`, 10, 60))
    )
      throw new HttpException(
        'Please wait before opening another chat session.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    const organization = await this.prisma.organization.findUnique({
      where: { id: domain.organizationId },
      select: { widgetIdentityLinkingEnabled: true },
    });
    const mayLink = organization?.widgetIdentityLinkingEnabled === true;
    if (requestedAnonymousId && !/^[A-Za-z0-9_-]{40,60}$/.test(requestedAnonymousId))
      throw new BadRequestException('Anonymous identity token is invalid.');
    const anonymousId = mayLink && requestedAnonymousId ? requestedAnonymousId : createSecret();
    const token = createSecret();
    const session: WidgetSession = {
      organizationId: domain.organizationId,
      domainId: domain.id,
      anonymousId,
      origin: domain.origin,
    };
    await this.redis.setExpiring(
      `widget:session:${hashSecret(token)}`,
      JSON.stringify(session),
      WIDGET_SESSION_SECONDS,
    );
    return {
      token,
      expiresIn: WIDGET_SESSION_SECONDS,
      anonymousId,
      organizationId: domain.organizationId,
      identityLinkingEnabled: mayLink,
    };
  }

  async validate(token: string, originInput: string | undefined): Promise<WidgetSession> {
    if (!token) throw new UnauthorizedException('Widget session is missing or expired.');
    const origin = normalizedOrigin(originInput);
    const value = await this.redis.getValue(`widget:session:${hashSecret(token)}`);
    if (!value) throw new UnauthorizedException('Widget session is missing or expired.');
    let session: WidgetSession;
    try {
      session = JSON.parse(value) as WidgetSession;
    } catch {
      throw new UnauthorizedException('Widget session is invalid.');
    }
    if (session.origin !== origin.origin)
      throw new ForbiddenException('Widget session origin mismatch.');
    const domain = await this.prisma.organizationDomain.findFirst({
      where: {
        id: session.domainId,
        organizationId: session.organizationId,
        domain: origin.hostname,
        verifiedAt: { not: null },
        organization: { is: { deletedAt: null } },
      },
      select: { id: true },
    });
    if (!domain)
      throw new ForbiddenException('This website is no longer verified for HelpFlow chat.');
    return session;
  }

  async authorizeTicket(session: WidgetSession, ticketId: string) {
    const link = await this.prisma.customerIdentityLink.findFirst({
      where: { organizationId: session.organizationId, anonymousId: session.anonymousId },
      select: { customerId: true },
    });
    if (!link) throw new NotFoundException('Ticket not found.');
    const ticket = await this.prisma.ticket.findFirst({
      where: { id: ticketId, organizationId: session.organizationId, customerId: link.customerId },
      select: { id: true, customerId: true, status: true },
    });
    if (!ticket) throw new NotFoundException('Ticket not found.');
    return ticket;
  }

  async createTicket(token: string, origin: string | undefined, input: CreateWidgetTicketDto) {
    const session = await this.validate(token, origin);
    if (
      !(await this.redis.consumeRateLimit(
        `widget:create:${session.organizationId}:${session.anonymousId}`,
        5,
        3600,
      ))
    )
      throw new HttpException(
        'Chat ticket limit reached. Try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    let ticketId: string;
    try {
      ticketId = await this.prisma.$transaction(async (tx) => {
        const organization = await tx.organization.findFirst({
          where: { id: session.organizationId, deletedAt: null },
          select: { id: true },
        });
        if (!organization) throw new NotFoundException('Organization not found.');
        let customer = await tx.customer.findFirst({
          where: {
            organizationId: session.organizationId,
            identityLinks: {
              some: { organizationId: session.organizationId, anonymousId: session.anonymousId },
            },
          },
          select: { id: true },
        });
        if (!customer) {
          customer = await tx.customer.create({
            data: { organizationId: session.organizationId, name: 'Website visitor' },
            select: { id: true },
          });
          await tx.customerIdentityLink.create({
            data: {
              organizationId: session.organizationId,
              customerId: customer.id,
              anonymousId: session.anonymousId,
            },
          });
        }
        const conversation = await tx.conversation.create({
          data: {
            organizationId: session.organizationId,
            customerId: customer.id,
            subject: input.title.trim(),
            source: ConversationSource.PORTAL,
          },
          select: { id: true },
        });
        const ticket = await tx.ticket.create({
          data: {
            organizationId: session.organizationId,
            customerId: customer.id,
            conversationId: conversation.id,
            title: input.title.trim(),
            description: input.message.trim(),
          },
          select: { id: true },
        });
        await tx.ticketReply.create({
          data: {
            organizationId: session.organizationId,
            ticketId: ticket.id,
            body: input.message.trim(),
            visibility: ReplyVisibility.PUBLIC,
          },
        });
        await tx.ticketEvent.create({
          data: {
            organizationId: session.organizationId,
            ticketId: ticket.id,
            type: TicketEventType.CREATED,
            summary: 'Website chat conversation started.',
          },
        });
        await tx.customerHistoryEvent.create({
          data: {
            organizationId: session.organizationId,
            customerId: customer.id,
            eventType: 'TICKET_CREATED',
            resourceId: ticket.id,
            summary: 'Website chat conversation started.',
          },
        });
        return ticket.id;
      });
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'P2002')
        throw new ConflictException('Chat identity changed; refresh the widget and retry.');
      throw error;
    }
    await this.automation.enqueueTicketEvent(
      session.organizationId,
      ticketId,
      'TICKET_CREATED',
      ticketId,
    );
    await this.sla.onTicketCreated(session.organizationId, ticketId);
    return { ticketId, organizationId: session.organizationId };
  }

  async listTickets(token: string, origin: string | undefined) {
    const session = await this.validate(token, origin);
    const tickets = await this.prisma.ticket.findMany({
      where: {
        organizationId: session.organizationId,
        customer: {
          is: {
            identityLinks: {
              some: { organizationId: session.organizationId, anonymousId: session.anonymousId },
            },
          },
        },
      },
      select: { id: true, title: true, status: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' },
      take: 20,
    });
    return { organizationId: session.organizationId, tickets };
  }

  async listReplies(token: string, origin: string | undefined, ticketId: string, after?: string) {
    const session = await this.validate(token, origin);
    await this.authorizeTicket(session, ticketId);
    if (after && !/^[0-9a-f-]{36}$/i.test(after))
      throw new BadRequestException('Invalid reply cursor.');
    const replies = await this.prisma.ticketReply.findMany({
      where: {
        organizationId: session.organizationId,
        ticketId,
        visibility: ReplyVisibility.PUBLIC,
        ...(after ? { id: { gt: after } } : {}),
      },
      select: { id: true, body: true, createdAt: true, authorUserId: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: 100,
    });
    return {
      replies: replies.map(({ authorUserId, ...reply }) => ({
        ...reply,
        isCustomerMessage: !authorUserId,
      })),
    };
  }

  async createReply(
    token: string,
    origin: string | undefined,
    ticketId: string,
    input: CreateWidgetReplyDto,
  ) {
    const session = await this.validate(token, origin);
    const ticket = await this.authorizeTicket(session, ticketId);
    if (
      !(await this.redis.consumeRateLimit(
        `widget:reply:${session.organizationId}:${session.anonymousId}`,
        30,
        60,
      ))
    )
      throw new HttpException(
        'Please wait before sending another message.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    const reply = await this.prisma.$transaction(async (tx) => {
      const current = await tx.ticket.findFirst({
        where: {
          id: ticketId,
          organizationId: session.organizationId,
          customerId: ticket.customerId,
        },
        select: { id: true },
      });
      if (!current) throw new NotFoundException('Ticket not found.');
      const created = await tx.ticketReply.create({
        data: {
          organizationId: session.organizationId,
          ticketId,
          body: input.message.trim(),
          visibility: ReplyVisibility.PUBLIC,
        },
        select: { id: true, createdAt: true, visibility: true },
      });
      await tx.ticketEvent.create({
        data: {
          organizationId: session.organizationId,
          ticketId,
          type: TicketEventType.REPLY_ADDED,
          summary: 'Website visitor added a public reply.',
        },
      });
      await tx.ticket.update({
        where: { organizationId_id: { organizationId: session.organizationId, id: ticketId } },
        data: { updatedAt: new Date() },
      });
      return created;
    });
    this.realtime.publishReply(session.organizationId, ticketId, reply);
    return { reply: { id: reply.id, createdAt: reply.createdAt } };
  }
}
