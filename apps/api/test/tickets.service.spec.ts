import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { OrganizationRole, TicketStatus } from '../src/generated/prisma/enums';
import { TicketsService } from '../src/tickets/tickets.service';
import type { ListTicketsQueryDto } from '../src/tickets/tickets.dto';

const organizationId = 'db942f29-3ea2-4502-8b24-4196976f8d01';
const userId = '70f135a3-f9a4-4d16-9b82-37a988d0d11b';
const ticketId = '886f360b-c83e-4444-8523-49f91ae20686';

describe('TicketsService', () => {
  it('stores shared inbox view filters only within the organization and records an audit event', async () => {
    const createView = vi.fn().mockResolvedValue({ id: 'view-1', name: 'Urgent' });
    const createAudit = vi.fn().mockResolvedValue({});
    const service = new TicketsService({
      savedInboxView: { create: createView },
      auditEvent: { create: createAudit },
    } as never);
    await service.createSavedInboxView(organizationId, userId, {
      name: ' Urgent ',
      priority: 'URGENT',
      tagId: ticketId,
    });
    expect(createView).toHaveBeenCalledWith({
      data: {
        organizationId,
        name: 'Urgent',
        filters: { priority: 'URGENT', tagId: ticketId },
        createdByUserId: userId,
      },
    });
    expect(createAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          organizationId,
          actorUserId: userId,
          action: 'inbox_view.created',
        }),
      }),
    );
  });

  it('does not delete a saved view belonging to another organization', async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const deleteView = vi.fn();
    const service = new TicketsService({
      savedInboxView: { findFirst, delete: deleteView },
    } as never);
    await expect(
      service.deleteSavedInboxView(organizationId, userId, ticketId),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(findFirst).toHaveBeenCalledWith({
      where: { organizationId, id: ticketId },
      select: { id: true },
    });
    expect(deleteView).not.toHaveBeenCalled();
  });

  it('rejects a team handoff when the target team is outside the ticket organization', async () => {
    const findTicket = vi.fn().mockResolvedValue({ id: ticketId, status: TicketStatus.OPEN });
    const findMember = vi.fn().mockResolvedValue({ role: OrganizationRole.AGENT });
    const findTeam = vi.fn().mockResolvedValue(null);
    const transaction = vi.fn();
    const service = new TicketsService({
      ticket: { findFirst: findTicket },
      membership: { findFirst: findMember },
      supportTeam: { findFirst: findTeam },
      $transaction: transaction,
    } as never);
    await expect(
      service.handoff(
        organizationId,
        userId,
        OrganizationRole.AGENT,
        ticketId,
        'fcbd8235-498b-4bda-9a89-462710e62e22',
        '1fe29881-dff1-41c7-b246-1f7b79e36dc6',
        'CUSTOMER_EXPERTISE',
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(findTeam).toHaveBeenCalledWith({
      where: {
        organizationId,
        id: 'fcbd8235-498b-4bda-9a89-462710e62e22',
        members: {
          some: { organizationId, userId: '1fe29881-dff1-41c7-b246-1f7b79e36dc6' },
        },
      },
      select: { id: true, name: true },
    });
    expect(transaction).not.toHaveBeenCalled();
  });

  it('requires a structured reason before a Supervisor manually overrides assignment', async () => {
    const findTicket = vi.fn().mockResolvedValue({
      id: ticketId,
      status: TicketStatus.OPEN,
      assignee: { userId },
    });
    const transaction = vi.fn();
    const service = new TicketsService({
      ticket: { findFirst: findTicket },
      $transaction: transaction,
    } as never);
    await expect(
      service.assign(
        organizationId,
        userId,
        OrganizationRole.SUPERVISOR,
        ticketId,
        '1fe29881-dff1-41c7-b246-1f7b79e36dc6',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('accepts one rating only for the requesting customer own resolved ticket', async () => {
    const findTicket = vi.fn().mockResolvedValue({ id: ticketId, customerId: 'customer-1' });
    const findSatisfaction = vi.fn().mockResolvedValue(null);
    const createSatisfaction = vi
      .fn()
      .mockResolvedValue({ score: 4, comment: 'Helpful', submittedAt: new Date() });
    const createAudit = vi.fn().mockResolvedValue({});
    const service = new TicketsService({
      ticket: { findFirst: findTicket },
      ticketSatisfaction: { findUnique: findSatisfaction, create: createSatisfaction },
      auditEvent: { create: createAudit },
    } as never);
    await service.submitCustomerSatisfaction(organizationId, userId, ticketId, {
      score: 4,
      comment: ' Helpful ',
    });
    expect(findTicket).toHaveBeenCalledWith({
      where: {
        organizationId,
        id: ticketId,
        status: 'RESOLVED',
        customer: { is: { accountUserId: userId } },
      },
      select: { id: true, customerId: true },
    });
    expect(createSatisfaction).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { organizationId, ticketId, customerId: 'customer-1', score: 4, comment: 'Helpful' },
      }),
    );
    expect(createAudit).toHaveBeenCalledOnce();
  });

  it('rejects a second CSAT response for a ticket', async () => {
    const service = new TicketsService({
      ticket: { findFirst: vi.fn().mockResolvedValue({ id: ticketId, customerId: 'customer-1' }) },
      ticketSatisfaction: {
        findUnique: vi.fn().mockResolvedValue({ id: 'existing' }),
        create: vi.fn(),
      },
    } as never);
    await expect(
      service.submitCustomerSatisfaction(organizationId, userId, ticketId, { score: 5 }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('scopes Agent inbox searches to tickets assigned to that Agent', async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const service = new TicketsService({ ticket: { findMany } } as never);
    await service.list(organizationId, userId, OrganizationRole.AGENT, {
      status: TicketStatus.OPEN,
    } as ListTicketsQueryDto);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          organizationId,
          status: TicketStatus.OPEN,
          assignee: { is: { userId } },
        }),
      }),
    );
  });

  it('rejects an Agent filter that requests another member assignment scope', async () => {
    const findMany = vi.fn();
    const service = new TicketsService({ ticket: { findMany } } as never);
    await expect(
      service.list(organizationId, userId, OrganizationRole.AGENT, {
        assignedUserId: ticketId,
      } as ListTicketsQueryDto),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(findMany).not.toHaveBeenCalled();
  });

  it('does not let an Agent create a ticket for a customer outside an assigned resource', async () => {
    const customerLookup = vi.fn();
    const service = new TicketsService({ customer: { findFirst: customerLookup } } as never);
    await expect(
      service.create(organizationId, userId, OrganizationRole.AGENT, {
        customerId: ticketId,
        title: 'Request',
        description: 'Details',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(customerLookup).not.toHaveBeenCalled();
  });

  it('does not convert a conversation outside the organization scope', async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const service = new TicketsService({ conversation: { findFirst } } as never);
    await expect(
      service.create(organizationId, userId, OrganizationRole.OWNER, {
        conversationId: ticketId,
        title: 'Request',
        description: 'Details',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(findFirst).toHaveBeenCalledWith({
      where: { id: ticketId, organizationId },
      select: { customerId: true, ticket: { select: { id: true } } },
    });
  });

  it('does not create more than one ticket for a conversation', async () => {
    const findFirst = vi
      .fn()
      .mockResolvedValue({ customerId: userId, ticket: { id: 'existing-ticket' } });
    const transaction = vi.fn();
    const service = new TicketsService({
      conversation: { findFirst },
      $transaction: transaction,
    } as never);
    await expect(
      service.create(organizationId, userId, OrganizationRole.OWNER, {
        conversationId: ticketId,
        title: 'Request',
        description: 'Details',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('returns not found for tickets outside the caller assignment scope', async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const service = new TicketsService({ ticket: { findFirst } } as never);
    await expect(
      service.get(organizationId, userId, OrganizationRole.AGENT, ticketId),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: ticketId, organizationId, assignee: { is: { userId } } },
      }),
    );
  });

  it('rejects invalid status transitions before writing events', async () => {
    const findFirst = vi.fn().mockResolvedValue({ id: ticketId, status: TicketStatus.RESOLVED });
    const transaction = vi.fn();
    const service = new TicketsService({
      ticket: { findFirst },
      $transaction: transaction,
    } as never);
    await expect(
      service.update(organizationId, userId, OrganizationRole.OWNER, ticketId, {
        status: TicketStatus.PENDING,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('denies customers from posting internal notes', async () => {
    const findFirst = vi.fn().mockResolvedValue({ id: ticketId, status: TicketStatus.OPEN });
    const transaction = vi.fn();
    const service = new TicketsService({
      ticket: { findFirst },
      $transaction: transaction,
    } as never);
    await expect(
      service.reply(organizationId, userId, OrganizationRole.CUSTOMER, ticketId, {
        body: 'Private text',
        visibility: 'INTERNAL',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('requires organization-owned customer and ticket scope before self ticket access', async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const service = new TicketsService({ ticket: { findFirst } } as never);
    await expect(
      service.getCustomerTicket(organizationId, userId, ticketId),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: ticketId,
          organizationId,
          customer: { is: { accountUserId: userId } },
        }),
        include: expect.objectContaining({
          replies: expect.objectContaining({ where: { visibility: 'PUBLIC' } }),
        }),
      }),
    );
  });

  it('loads persisted public reply pages only within the authorized ticket scope', async () => {
    const ticketLookup = vi.fn().mockResolvedValue({ id: ticketId, status: TicketStatus.OPEN });
    const findMany = vi.fn().mockResolvedValue([]);
    const service = new TicketsService({
      ticket: { findFirst: ticketLookup },
      ticketReply: { findMany },
    } as never);
    await service.listReplies(
      organizationId,
      userId,
      OrganizationRole.CUSTOMER,
      ticketId,
      undefined,
      25,
    );
    expect(ticketLookup).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          organizationId,
          id: ticketId,
          customer: { is: { accountUserId: userId } },
        }),
      }),
    );
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organizationId, ticketId, visibility: 'PUBLIC' },
        take: 26,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
    );
  });

  it('rejects a reply cursor belonging to another ticket or organization', async () => {
    const findFirst = vi.fn().mockResolvedValueOnce({ id: ticketId }).mockResolvedValueOnce(null);
    const findMany = vi.fn();
    const service = new TicketsService({
      ticket: { findFirst },
      ticketReply: { findFirst, findMany },
    } as never);
    await expect(
      service.listReplies(organizationId, userId, OrganizationRole.VIEWER, ticketId, userId),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(findMany).not.toHaveBeenCalled();
  });

  it('marks only unread public replies in an authorized ticket as read', async () => {
    const findFirst = vi.fn().mockResolvedValue({ id: ticketId, status: TicketStatus.OPEN });
    const updateMany = vi.fn().mockResolvedValue({ count: 2 });
    const service = new TicketsService({
      ticket: { findFirst },
      ticketReply: { updateMany },
    } as never);
    await expect(
      service.markRepliesRead(organizationId, userId, OrganizationRole.AGENT, ticketId),
    ).resolves.toEqual({ updated: 2 });
    expect(updateMany).toHaveBeenCalledWith({
      where: {
        organizationId,
        ticketId,
        visibility: 'PUBLIC',
        authorUserId: { not: userId },
        readAt: null,
      },
      data: { readAt: expect.any(Date) },
    });
  });

  it('keeps Viewer replies read-only', async () => {
    const findFirst = vi.fn();
    const updateMany = vi.fn();
    const service = new TicketsService({
      ticket: { findFirst },
      ticketReply: { updateMany },
    } as never);
    await expect(
      service.markRepliesRead(organizationId, userId, OrganizationRole.VIEWER, ticketId),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(findFirst).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();
  });
});
