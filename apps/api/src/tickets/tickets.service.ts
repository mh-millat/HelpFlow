import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  AccountStatus,
  ConversationSource,
  OrganizationRole,
  ReplyVisibility,
  TicketEventType,
  TicketStatus,
} from '../generated/prisma/enums';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { ROLE_PERMISSIONS } from '../organizations/permissions';
import type {
  CreateCustomerTicketDto,
  CreateReplyDto,
  CreateSupportTagDto,
  CreateTicketDto,
  ListTicketsQueryDto,
  UpdateTicketDto,
} from './tickets.dto';
import { AutomationService } from '../automation/automation.service';
import { SlaService } from '../sla/sla.service';
import { TeamsService } from '../teams/teams.service';
import { WebhooksService } from '../webhooks/webhooks.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

const ticketInclude = {
  customer: { select: { id: true, name: true, company: true, contacts: true } },
  assignee: {
    include: {
      membership: { include: { user: { select: { id: true, name: true, email: true } } } },
    },
  },
  tags: { include: { tag: true } },
  conversation: { select: { id: true, source: true, createdAt: true } },
};

type TicketRole = OrganizationRole;

function staffScope(
  organizationId: string,
  userId: string,
  role: TicketRole,
): Prisma.TicketWhereInput {
  return {
    organizationId,
    ...(role === OrganizationRole.AGENT || role === OrganizationRole.SUPERVISOR
      ? { assignee: { is: { userId } } }
      : {}),
  };
}

function isStaffManager(role: TicketRole): boolean {
  return role === OrganizationRole.OWNER || role === OrganizationRole.ADMIN;
}

@Injectable()
export class TicketsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly automation?: AutomationService,
    @Optional() private readonly sla?: SlaService,
    @Optional() private readonly teams?: TeamsService,
    @Optional() private readonly webhooks?: WebhooksService,
    @Optional() private readonly realtime?: RealtimeGateway,
  ) {}

  async list(organizationId: string, userId: string, role: TicketRole, query: ListTicketsQueryDto) {
    if (
      (role === OrganizationRole.AGENT || role === OrganizationRole.SUPERVISOR) &&
      query.assignedUserId &&
      query.assignedUserId !== userId
    ) {
      throw new ForbiddenException('You can only view tickets assigned within your own scope.');
    }
    const where: Prisma.TicketWhereInput = {
      ...staffScope(organizationId, userId, role),
      ...(query.q?.trim()
        ? {
            OR: [
              { title: { contains: query.q.trim(), mode: 'insensitive' } },
              { customer: { is: { name: { contains: query.q.trim(), mode: 'insensitive' } } } },
              { description: { contains: query.q.trim(), mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.priority ? { priority: query.priority } : {}),
      ...(query.category ? { category: query.category } : {}),
      ...(query.assignedUserId ? { assignee: { is: { userId: query.assignedUserId } } } : {}),
      ...(query.tagId ? { tags: { some: { tagId: query.tagId, organizationId } } } : {}),
    };
    if (query.cursor) {
      const cursorExists = await this.prisma.ticket.findFirst({
        where: { id: query.cursor, ...staffScope(organizationId, userId, role) },
        select: { id: true },
      });
      if (!cursorExists)
        throw new BadRequestException('The ticket cursor is invalid for this inbox scope.');
    }
    const sortOrder = query.sortOrder ?? 'desc';
    const orderBy = [
      { [query.sortBy ?? 'updatedAt']: sortOrder },
      { id: 'asc' as const },
    ] as Prisma.TicketOrderByWithRelationInput[];
    const rows = await this.prisma.ticket.findMany({
      where,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      take: (query.limit ?? 25) + 1,
      orderBy,
      include: ticketInclude,
    });
    const hasMore = rows.length > (query.limit ?? 25);
    const tickets = hasMore ? rows.slice(0, query.limit ?? 25) : rows;
    return { tickets, nextCursor: hasMore ? (tickets.at(-1)?.id ?? null) : null };
  }

  async savedInboxViews(organizationId: string) {
    return {
      views: await this.prisma.savedInboxView.findMany({
        where: { organizationId },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      }),
    };
  }

  async createSavedInboxView(
    organizationId: string,
    userId: string,
    input: {
      name: string;
      status?: string;
      priority?: string;
      category?: string;
      assignedUserId?: string;
      tagId?: string;
    },
  ) {
    const filters = Object.fromEntries(
      Object.entries({
        status: input.status,
        priority: input.priority,
        category: input.category,
        assignedUserId: input.assignedUserId,
        tagId: input.tagId,
      }).filter(([, value]) => value !== undefined),
    );
    const view = await this.prisma.savedInboxView.create({
      data: { organizationId, name: input.name.trim(), filters, createdByUserId: userId },
    });
    await this.prisma.auditEvent.create({
      data: {
        organizationId,
        actorUserId: userId,
        action: 'inbox_view.created',
        targetType: 'saved_inbox_view',
        targetId: view.id,
      },
    });
    return { view };
  }

  async deleteSavedInboxView(organizationId: string, userId: string, viewId: string) {
    const view = await this.prisma.savedInboxView.findFirst({
      where: { organizationId, id: viewId },
      select: { id: true },
    });
    if (!view) throw new NotFoundException('Saved inbox view not found.');
    await this.prisma.savedInboxView.delete({
      where: { organizationId_id: { organizationId, id: viewId } },
    });
    await this.prisma.auditEvent.create({
      data: {
        organizationId,
        actorUserId: userId,
        action: 'inbox_view.deleted',
        targetType: 'saved_inbox_view',
        targetId: viewId,
      },
    });
    return { deleted: true };
  }

  async get(
    organizationId: string,
    userId: string,
    role: TicketRole,
    ticketId: string,
    customerOnly = false,
  ) {
    const ticket = await this.prisma.ticket.findFirst({
      where: {
        id: ticketId,
        ...staffScope(organizationId, userId, role),
        ...(customerOnly ? { customer: { is: { accountUserId: userId } } } : {}),
      },
      include: {
        ...ticketInclude,
        replies: {
          where: customerOnly ? { visibility: ReplyVisibility.PUBLIC } : {},
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          take: 200,
          include: {
            author: { select: { id: true, name: true } },
            attachments: {
              where: { status: 'CLEAN' },
              select: { id: true, fileName: true, mediaType: true, byteSize: true },
              orderBy: { createdAt: 'asc' },
            },
          },
        },
        events: customerOnly
          ? false
          : { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 100 },
        satisfaction: customerOnly
          ? { select: { score: true, comment: true, submittedAt: true } }
          : false,
      },
    });
    if (!ticket) throw new NotFoundException('Ticket not found.');
    return { ticket };
  }

  async create(
    organizationId: string,
    actorUserId: string,
    role: TicketRole,
    input: CreateTicketDto,
  ) {
    if (!isStaffManager(role)) {
      throw new ForbiddenException(
        'Only an Owner or Admin can create a ticket for another customer.',
      );
    }
    let customerId = input.customerId;
    if (input.conversationId) {
      const conversation = await this.prisma.conversation.findFirst({
        where: { id: input.conversationId, organizationId },
        select: { customerId: true, ticket: { select: { id: true } } },
      });
      if (!conversation) throw new NotFoundException('Conversation not found.');
      if (conversation.ticket)
        throw new ConflictException('This conversation already has a ticket.');
      if (customerId && customerId !== conversation.customerId) {
        throw new BadRequestException('Ticket customer must match the conversation customer.');
      }
      customerId = conversation.customerId;
    }
    if (!customerId) throw new BadRequestException('Choose a customer or a source conversation.');
    await this.assertCustomer(organizationId, customerId);
    const assignedUserId = input.assignedUserId;
    if (assignedUserId) await this.assertAssignable(organizationId, assignedUserId);
    const tagIds = await this.validateTags(organizationId, input.tagIds ?? []);
    let ticketId: string;
    try {
      ticketId = await this.prisma.$transaction(async (tx) => {
        const ticket = await tx.ticket.create({
          data: {
            organizationId,
            customerId,
            conversationId: input.conversationId,
            title: input.title.trim(),
            description: input.description.trim(),
            priority: input.priority,
            category: input.category,
            language: input.language?.trim().toLowerCase(),
          },
          select: { id: true },
        });
        if (assignedUserId) {
          await tx.ticketAssignment.create({
            data: { organizationId, ticketId: ticket.id, userId: assignedUserId },
          });
        }
        if (tagIds.length) {
          await tx.ticketTag.createMany({
            data: tagIds.map((tagId) => ({ organizationId, ticketId: ticket.id, tagId })),
          });
        }
        await tx.ticketReply.create({
          data: {
            organizationId,
            ticketId: ticket.id,
            authorUserId: actorUserId,
            body: input.description.trim(),
            visibility: ReplyVisibility.PUBLIC,
          },
        });
        const createdEvent = await tx.ticketEvent.create({
          data: {
            organizationId,
            ticketId: ticket.id,
            actorUserId,
            type: TicketEventType.CREATED,
            summary: 'Ticket created.',
          },
        });
        await this.webhooks?.enqueueFromTransaction(
          tx,
          organizationId,
          'ticket.created',
          createdEvent.id,
          {
            ticketId: ticket.id,
            priority: input.priority,
            category: input.category,
          },
        );
        await tx.customerHistoryEvent.create({
          data: {
            organizationId,
            customerId,
            eventType: 'TICKET_CREATED',
            resourceId: ticket.id,
            summary: 'Support ticket created.',
          },
        });
        return ticket.id;
      });
    } catch (error) {
      if (
        input.conversationId &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('This conversation already has a ticket.');
      }
      throw error;
    }
    await this.automation?.enqueueTicketEvent(organizationId, ticketId, 'TICKET_CREATED', ticketId);
    await this.sla?.onTicketCreated(organizationId, ticketId);
    return this.get(organizationId, actorUserId, role, ticketId);
  }

  async createCustomerTicket(
    organizationId: string,
    userId: string,
    input: CreateCustomerTicketDto,
  ) {
    const customer = await this.prisma.customer.findUnique({
      where: { organizationId_accountUserId: { organizationId, accountUserId: userId } },
      select: { id: true },
    });
    if (!customer)
      throw new NotFoundException('Create your customer profile before submitting a ticket.');
    const ticketId = await this.prisma.$transaction(async (tx) => {
      const conversation = await tx.conversation.create({
        data: {
          organizationId,
          customerId: customer.id,
          subject: input.title.trim(),
          source: ConversationSource.PORTAL,
        },
        select: { id: true },
      });
      const ticket = await tx.ticket.create({
        data: {
          organizationId,
          customerId: customer.id,
          conversationId: conversation.id,
          title: input.title.trim(),
          description: input.description.trim(),
          language: input.language?.trim().toLowerCase(),
        },
        select: { id: true },
      });
      await tx.ticketReply.create({
        data: {
          organizationId,
          ticketId: ticket.id,
          authorUserId: userId,
          body: input.description.trim(),
          visibility: ReplyVisibility.PUBLIC,
        },
      });
      const createdEvent = await tx.ticketEvent.create({
        data: {
          organizationId,
          ticketId: ticket.id,
          actorUserId: userId,
          type: TicketEventType.CREATED,
          summary: 'Customer submitted a ticket.',
        },
      });
      await this.webhooks?.enqueueFromTransaction(
        tx,
        organizationId,
        'ticket.created',
        createdEvent.id,
        {
          ticketId: ticket.id,
          source: 'customer_portal',
        },
      );
      await tx.customerHistoryEvent.create({
        data: {
          organizationId,
          customerId: customer.id,
          eventType: 'TICKET_CREATED',
          resourceId: ticket.id,
          summary: 'Support ticket submitted.',
        },
      });
      return ticket.id;
    });
    await this.automation?.enqueueTicketEvent(organizationId, ticketId, 'TICKET_CREATED', ticketId);
    await this.sla?.onTicketCreated(organizationId, ticketId);
    return this.getCustomerTicket(organizationId, userId, ticketId);
  }

  async listCustomerTickets(organizationId: string, userId: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { organizationId_accountUserId: { organizationId, accountUserId: userId } },
      select: { id: true },
    });
    if (!customer) throw new NotFoundException('Customer profile not found.');
    const tickets = await this.prisma.ticket.findMany({
      where: { organizationId, customerId: customer.id },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      take: 100,
      include: {
        ...ticketInclude,
        satisfaction: { select: { score: true, comment: true, submittedAt: true } },
        replies: {
          where: { visibility: ReplyVisibility.PUBLIC },
          orderBy: { createdAt: 'asc' },
          take: 200,
          include: {
            attachments: {
              where: { status: 'CLEAN' },
              select: { id: true, fileName: true, mediaType: true, byteSize: true },
              orderBy: { createdAt: 'asc' },
            },
          },
        },
      },
    });
    return { tickets };
  }

  async submitCustomerSatisfaction(
    organizationId: string,
    userId: string,
    ticketId: string,
    input: { score: number; comment?: string },
  ) {
    const ticket = await this.prisma.ticket.findFirst({
      where: {
        organizationId,
        id: ticketId,
        status: 'RESOLVED',
        customer: { is: { accountUserId: userId } },
      },
      select: { id: true, customerId: true },
    });
    if (!ticket) throw new NotFoundException('Resolved customer ticket not found.');
    const existing = await this.prisma.ticketSatisfaction.findUnique({
      where: { organizationId_ticketId: { organizationId, ticketId } },
      select: { id: true },
    });
    if (existing)
      throw new ConflictException('Feedback has already been submitted for this ticket.');
    const satisfaction = await this.prisma.ticketSatisfaction.create({
      data: {
        organizationId,
        ticketId,
        customerId: ticket.customerId,
        score: input.score,
        comment: input.comment?.trim() || null,
      },
      select: { score: true, comment: true, submittedAt: true },
    });
    await this.prisma.auditEvent.create({
      data: {
        organizationId,
        actorUserId: userId,
        action: 'ticket.satisfaction_submitted',
        targetType: 'ticket',
        targetId: ticketId,
      },
    });
    return { satisfaction };
  }

  getCustomerTicket(organizationId: string, userId: string, ticketId: string) {
    return this.get(organizationId, userId, OrganizationRole.CUSTOMER, ticketId, true);
  }

  async listReplies(
    organizationId: string,
    userId: string,
    role: TicketRole,
    ticketId: string,
    after?: string,
    limit = 50,
  ) {
    await this.findAuthorized(organizationId, userId, role, ticketId);
    const customerOnly = role === OrganizationRole.CUSTOMER;
    const visibility = customerOnly ? { visibility: ReplyVisibility.PUBLIC } : {};
    if (after) {
      const cursor = await this.prisma.ticketReply.findFirst({
        where: { id: after, organizationId, ticketId, ...visibility },
        select: { id: true },
      });
      if (!cursor)
        throw new BadRequestException('Message cursor is invalid for this conversation.');
    }
    const rows = await this.prisma.ticketReply.findMany({
      where: { organizationId, ticketId, ...visibility },
      ...(after ? { cursor: { id: after }, skip: 1 } : {}),
      take: limit + 1,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      include: {
        author: { select: { id: true, name: true } },
        attachments: {
          where: { status: 'CLEAN' },
          select: { id: true, fileName: true, mediaType: true, byteSize: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    const hasMore = rows.length > limit;
    const replies = hasMore ? rows.slice(0, limit) : rows;
    return { replies, nextCursor: hasMore ? (replies.at(-1)?.id ?? null) : null };
  }

  async markRepliesRead(
    organizationId: string,
    userId: string,
    role: TicketRole,
    ticketId: string,
  ) {
    if (role === OrganizationRole.VIEWER) {
      throw new ForbiddenException('Viewers have read-only access and cannot update read state.');
    }
    await this.findAuthorized(organizationId, userId, role, ticketId);
    const replies = await this.prisma.ticketReply.updateMany({
      where: {
        organizationId,
        ticketId,
        visibility: ReplyVisibility.PUBLIC,
        authorUserId: { not: userId },
        readAt: null,
      },
      data: { readAt: new Date() },
    });
    return { updated: replies.count };
  }

  async update(
    organizationId: string,
    actorUserId: string,
    role: TicketRole,
    ticketId: string,
    input: UpdateTicketDto,
  ) {
    const current = await this.findAuthorized(organizationId, actorUserId, role, ticketId);
    if (input.status && input.status !== current.status) {
      if (!ROLE_PERMISSIONS[role].includes('support.resolve'))
        throw new ForbiddenException('You cannot change ticket status.');
      if (!this.canTransition(current.status, input.status)) {
        throw new BadRequestException(
          `Ticket cannot transition from ${current.status} to ${input.status}.`,
        );
      }
    }
    const tagIds =
      input.tagIds === undefined
        ? undefined
        : await this.validateTags(organizationId, input.tagIds);
    let priorityEventId: string | undefined;
    await this.prisma.$transaction(
      async (tx) => {
        const changed = await tx.ticket.updateMany({
          where: {
            id: ticketId,
            status: current.status,
            ...staffScope(organizationId, actorUserId, role),
          },
          data: {
            ...(input.title !== undefined ? { title: input.title.trim() } : {}),
            ...(input.description !== undefined ? { description: input.description.trim() } : {}),
            ...(input.status !== undefined ? { status: input.status } : {}),
            ...(input.priority !== undefined ? { priority: input.priority } : {}),
            ...(input.category !== undefined ? { category: input.category } : {}),
          },
        });
        if (changed.count !== 1)
          throw new ConflictException(
            'Ticket changed while this update was being saved. Reload and try again.',
          );
        if (tagIds !== undefined) {
          await tx.ticketTag.deleteMany({ where: { organizationId, ticketId } });
          if (tagIds.length)
            await tx.ticketTag.createMany({
              data: tagIds.map((tagId) => ({ organizationId, ticketId, tagId })),
            });
        }
        const type =
          input.status !== undefined && input.status !== current.status
            ? TicketEventType.STATUS_CHANGED
            : tagIds !== undefined
              ? TicketEventType.TAGS_CHANGED
              : TicketEventType.UPDATED;
        const event = await tx.ticketEvent.create({
          data: {
            organizationId,
            ticketId,
            actorUserId,
            type,
            summary:
              type === TicketEventType.STATUS_CHANGED
                ? `Status changed to ${input.status}.`
                : 'Ticket updated.',
          },
        });
        await this.webhooks?.enqueueFromTransaction(
          tx,
          organizationId,
          type === TicketEventType.STATUS_CHANGED ? 'ticket.status_changed' : 'ticket.updated',
          event.id,
          {
            ticketId,
            eventType: type,
            status: input.status ?? current.status,
            priority: input.priority ?? current.priority,
          },
        );
        if (input.priority !== undefined && input.priority !== current.priority)
          priorityEventId = event.id;
        if (input.status !== undefined && input.status !== current.status) {
          const ticket = await tx.ticket.findUnique({
            where: { id: ticketId },
            select: { customerId: true },
          });
          if (ticket) {
            await tx.customerHistoryEvent.create({
              data: {
                organizationId,
                customerId: ticket.customerId,
                eventType: 'TICKET_STATUS',
                resourceId: ticketId,
                summary: `Support ticket status changed to ${input.status}.`,
              },
            });
          }
        }
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    if (priorityEventId)
      await this.automation?.enqueueTicketEvent(
        organizationId,
        ticketId,
        'TICKET_PRIORITY_CHANGED',
        priorityEventId,
      );
    if (input.status !== undefined && input.status !== current.status)
      await this.sla?.recordResolution(
        organizationId,
        ticketId,
        input.status === TicketStatus.RESOLVED,
      );
    return this.get(organizationId, actorUserId, role, ticketId);
  }

  async assign(
    organizationId: string,
    actorUserId: string,
    role: TicketRole,
    ticketId: string,
    assigneeId: string | null,
    overrideReason?: string,
    handoffTeam?: { id: string; name: string },
  ) {
    await this.findAuthorized(organizationId, actorUserId, role, ticketId);
    if (assigneeId && !handoffTeam && !ROLE_PERMISSIONS[role].includes('support.assign')) {
      throw new ForbiddenException('You cannot assign tickets.');
    }
    if (assigneeId && role === OrganizationRole.SUPERVISOR && !overrideReason) {
      throw new BadRequestException(
        'Choose a structured reason for a supervisor assignment override.',
      );
    }
    if (assigneeId) await this.assertAssignable(organizationId, assigneeId);
    let assignmentEventId = '';
    await this.prisma.$transaction(
      async (tx) => {
        const stillAuthorized = await tx.ticket.findFirst({
          where: { id: ticketId, ...staffScope(organizationId, actorUserId, role) },
          select: { id: true },
        });
        if (!stillAuthorized) throw new NotFoundException('Ticket not found.');
        if (handoffTeam && assigneeId) {
          const teamMembership = await tx.supportTeam.findFirst({
            where: {
              organizationId,
              id: handoffTeam.id,
              members: { some: { organizationId, userId: assigneeId } },
            },
            select: { id: true },
          });
          const activeTarget = await tx.membership.findFirst({
            where: {
              organizationId,
              userId: assigneeId,
              role: { in: [OrganizationRole.AGENT, OrganizationRole.SUPERVISOR] },
              user: { status: AccountStatus.ACTIVE },
            },
            select: { id: true },
          });
          if (!teamMembership || !activeTarget)
            throw new NotFoundException(
              'The handoff target is no longer an active member of this team.',
            );
        }
        if (assigneeId) {
          await tx.ticketAssignment.upsert({
            where: { organizationId_ticketId: { organizationId, ticketId } },
            create: { organizationId, ticketId, userId: assigneeId },
            update: { userId: assigneeId, assignedAt: new Date() },
          });
        } else {
          await tx.ticketAssignment.deleteMany({ where: { organizationId, ticketId } });
        }
        await tx.assignmentHistory.create({
          data: {
            organizationId,
            ticketId,
            userId: assigneeId ?? null,
            reason: assigneeId
              ? handoffTeam
                ? `TEAM_HANDOFF_${overrideReason}`
                : role === OrganizationRole.SUPERVISOR
                  ? `SUPERVISOR_OVERRIDE_${overrideReason}`
                  : 'MANUAL_ASSIGNMENT'
              : 'MANUAL_UNASSIGNMENT',
          },
        });
        await tx.ticket.update({ where: { id: ticketId }, data: { updatedAt: new Date() } });
        const assignmentEvent = await tx.ticketEvent.create({
          data: {
            organizationId,
            ticketId,
            actorUserId,
            type: TicketEventType.ASSIGNED,
            summary: assigneeId
              ? handoffTeam
                ? `Ticket handed off to ${handoffTeam.name}; reason: ${overrideReason?.toLowerCase().replaceAll('_', ' ')}.`
                : role === OrganizationRole.SUPERVISOR
                  ? `Supervisor override assignment: ${overrideReason?.toLowerCase().replaceAll('_', ' ')}.`
                  : 'Ticket assigned to a support member.'
              : 'Ticket unassigned.',
          },
        });
        await tx.auditEvent.create({
          data: {
            organizationId,
            actorUserId,
            action:
              assigneeId && handoffTeam
                ? `ticket.handoff.${overrideReason?.toLowerCase()}.${handoffTeam.id}`
                : assigneeId && role === OrganizationRole.SUPERVISOR
                  ? `ticket.assignment.override.${overrideReason?.toLowerCase()}`
                  : assigneeId
                    ? 'ticket.assignment.manual'
                    : 'ticket.assignment.cleared',
            targetType: 'ticket',
            targetId: ticketId,
          },
        });
        await this.webhooks?.enqueueFromTransaction(
          tx,
          organizationId,
          'ticket.assigned',
          assignmentEvent.id,
          {
            ticketId,
            assigneeId,
          },
        );
        assignmentEventId = assignmentEvent.id;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    if (assigneeId && assignmentEventId)
      await this.teams?.notify({
        organizationId,
        userId: assigneeId,
        kind: 'TICKET_ASSIGNED',
        title: 'Ticket assigned',
        body: 'A support ticket was assigned to you.',
        resourceId: ticketId,
        dedupeKey: `assignment:${assignmentEventId}`,
      });
    return this.get(organizationId, actorUserId, role, ticketId);
  }

  async handoff(
    organizationId: string,
    actorUserId: string,
    role: TicketRole,
    ticketId: string,
    teamId: string,
    assigneeId: string,
    reason: string,
  ) {
    await this.findAuthorized(organizationId, actorUserId, role, ticketId);
    await this.assertAssignable(organizationId, assigneeId);
    const team = await this.prisma.supportTeam.findFirst({
      where: {
        organizationId,
        id: teamId,
        members: { some: { organizationId, userId: assigneeId } },
      },
      select: { id: true, name: true },
    });
    if (!team)
      throw new NotFoundException('The selected Agent is not an active member of this team.');
    return this.assign(organizationId, actorUserId, role, ticketId, assigneeId, reason, team);
  }

  async reply(
    organizationId: string,
    actorUserId: string,
    role: TicketRole,
    ticketId: string,
    input: CreateReplyDto,
  ) {
    await this.findAuthorized(organizationId, actorUserId, role, ticketId);
    if (role === OrganizationRole.CUSTOMER && input.visibility === 'INTERNAL') {
      throw new ForbiddenException('Customers cannot create internal notes.');
    }
    const visibility =
      role === OrganizationRole.CUSTOMER
        ? ReplyVisibility.PUBLIC
        : (input.visibility ?? ReplyVisibility.PUBLIC);
    if (input.mentionUserIds?.length && visibility !== ReplyVisibility.INTERNAL)
      throw new BadRequestException('Mentions are only available on internal notes.');
    if (input.mentionUserIds?.length)
      await this.teams?.validateMentionTargets(organizationId, input.mentionUserIds);
    if (input.clientMessageId) {
      const prior = await this.prisma.ticketReply.findUnique({
        where: {
          organizationId_ticketId_authorUserId_clientMessageId: {
            organizationId,
            ticketId,
            authorUserId: actorUserId,
            clientMessageId: input.clientMessageId,
          },
        },
      });
      if (prior)
        return this.get(
          organizationId,
          actorUserId,
          role,
          ticketId,
          role === OrganizationRole.CUSTOMER,
        );
    }
    let createdReplyId = '';
    await this.prisma.$transaction(
      async (tx) => {
        const stillAuthorized = await tx.ticket.findFirst({
          where: {
            id: ticketId,
            ...staffScope(organizationId, actorUserId, role),
            ...(role === OrganizationRole.CUSTOMER
              ? { customer: { is: { accountUserId: actorUserId } } }
              : {}),
          },
          select: { id: true, status: true, customerId: true },
        });
        if (!stillAuthorized) throw new NotFoundException('Ticket not found.');
        const reopens =
          role === OrganizationRole.CUSTOMER && stillAuthorized.status === TicketStatus.RESOLVED;
        const createdReply = await tx.ticketReply.create({
          data: {
            organizationId,
            ticketId,
            authorUserId: actorUserId,
            body: input.body.trim(),
            visibility,
            ...(input.clientMessageId ? { clientMessageId: input.clientMessageId } : {}),
          },
        });
        createdReplyId = createdReply.id;
        const replyEvent = await tx.ticketEvent.create({
          data: {
            organizationId,
            ticketId,
            actorUserId,
            type:
              visibility === ReplyVisibility.INTERNAL
                ? TicketEventType.INTERNAL_NOTE_ADDED
                : TicketEventType.REPLY_ADDED,
            summary:
              visibility === ReplyVisibility.INTERNAL
                ? 'Internal note added.'
                : 'Public reply added.',
          },
        });
        if (visibility === ReplyVisibility.PUBLIC)
          await this.webhooks?.enqueueFromTransaction(
            tx,
            organizationId,
            'ticket.reply_created',
            replyEvent.id,
            { ticketId, replyId: createdReply.id },
          );
        await tx.ticket.update({
          where: { id: ticketId },
          data: { updatedAt: new Date(), ...(reopens ? { status: TicketStatus.OPEN } : {}) },
        });
        if (reopens) {
          await tx.ticketEvent.create({
            data: {
              organizationId,
              ticketId,
              actorUserId,
              type: TicketEventType.STATUS_CHANGED,
              summary: 'Customer reply reopened the resolved ticket.',
            },
          });
          await tx.customerHistoryEvent.create({
            data: {
              organizationId,
              customerId: stillAuthorized.customerId,
              eventType: 'TICKET_STATUS',
              resourceId: ticketId,
              summary: 'Support ticket reopened after a customer reply.',
            },
          });
        }
        if (visibility === ReplyVisibility.PUBLIC) {
          await tx.customerHistoryEvent.create({
            data: {
              organizationId,
              customerId: stillAuthorized.customerId,
              eventType: 'TICKET_REPLY',
              resourceId: ticketId,
              summary: 'A public reply was added to a support ticket.',
            },
          });
        }
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    if (visibility === ReplyVisibility.PUBLIC && role !== OrganizationRole.CUSTOMER)
      await this.sla?.recordPublicReply(organizationId, ticketId);
    if (role === OrganizationRole.CUSTOMER && createdReplyId) {
      const ticket = await this.prisma.ticket.findFirst({
        where: { organizationId, id: ticketId },
        select: { assignee: { select: { userId: true } } },
      });
      if (ticket?.assignee)
        await this.teams?.notify({
          organizationId,
          userId: ticket.assignee.userId,
          kind: 'CUSTOMER_REPLY',
          title: 'New customer reply',
          body: 'A customer replied to an assigned ticket.',
          resourceId: ticketId,
          dedupeKey: `customer-reply:${createdReplyId}`,
        });
    }
    if (visibility === ReplyVisibility.INTERNAL && input.mentionUserIds?.length && createdReplyId)
      await this.teams?.notifyMentions(
        organizationId,
        actorUserId,
        ticketId,
        createdReplyId,
        input.mentionUserIds,
      );
    if (createdReplyId) {
      const createdReply = await this.prisma.ticketReply.findUnique({
        where: { id: createdReplyId },
        select: { id: true, visibility: true, createdAt: true },
      });
      if (createdReply) this.realtime?.publishReply(organizationId, ticketId, createdReply);
    }
    return this.get(
      organizationId,
      actorUserId,
      role,
      ticketId,
      role === OrganizationRole.CUSTOMER,
    );
  }

  listTags(organizationId: string) {
    return this.prisma.supportTag
      .findMany({ where: { organizationId }, orderBy: { name: 'asc' } })
      .then((tags) => ({ tags }));
  }

  async createTag(organizationId: string, input: CreateSupportTagDto) {
    try {
      return {
        tag: await this.prisma.supportTag.create({
          data: { organizationId, name: input.name.trim(), color: input.color },
        }),
      };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('A tag with this name already exists.');
      }
      throw error;
    }
  }

  async deleteTag(organizationId: string, tagId: string) {
    const result = await this.prisma.supportTag.deleteMany({
      where: { organizationId, id: tagId },
    });
    if (!result.count) throw new NotFoundException('Tag not found.');
    return { deleted: true };
  }

  private async findAuthorized(
    organizationId: string,
    userId: string,
    role: TicketRole,
    ticketId: string,
  ) {
    const ticket = await this.prisma.ticket.findFirst({
      where: {
        id: ticketId,
        ...staffScope(organizationId, userId, role),
        ...(role === OrganizationRole.CUSTOMER
          ? { customer: { is: { accountUserId: userId } } }
          : {}),
      },
      select: { id: true, status: true, priority: true, assignee: { select: { userId: true } } },
    });
    if (!ticket) throw new NotFoundException('Ticket not found.');
    return ticket;
  }

  private async assertCustomer(organizationId: string, customerId: string) {
    const exists = await this.prisma.customer.findFirst({
      where: { id: customerId, organizationId },
      select: { id: true },
    });
    if (!exists) throw new NotFoundException('Customer not found.');
  }

  private async validateTags(organizationId: string, tagIds: string[]) {
    const distinct = [...new Set(tagIds)];
    if (!distinct.length) return [];
    const count = await this.prisma.supportTag.count({
      where: { organizationId, id: { in: distinct } },
    });
    if (count !== distinct.length)
      throw new BadRequestException('One or more tags are not available in this organization.');
    return distinct;
  }

  private async assertAssignable(organizationId: string, userId: string) {
    const member = await this.prisma.membership.findFirst({
      where: { organizationId, userId, user: { status: AccountStatus.ACTIVE } },
      select: { role: true },
    });
    if (
      !member ||
      (member.role !== OrganizationRole.AGENT && member.role !== OrganizationRole.SUPERVISOR)
    ) {
      throw new BadRequestException(
        'Tickets can only be assigned to an Agent or Supervisor in this organization.',
      );
    }
  }

  private canTransition(from: TicketStatus, to: TicketStatus): boolean {
    const transitions: Record<TicketStatus, readonly TicketStatus[]> = {
      [TicketStatus.OPEN]: [TicketStatus.PENDING, TicketStatus.RESOLVED],
      [TicketStatus.PENDING]: [TicketStatus.OPEN, TicketStatus.RESOLVED],
      [TicketStatus.RESOLVED]: [TicketStatus.OPEN],
    };
    return transitions[from].includes(to);
  }
}
