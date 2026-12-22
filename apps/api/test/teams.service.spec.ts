import { describe, expect, it, vi } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { TeamsService } from '../src/teams/teams.service';
import { OrganizationRole } from '../src/generated/prisma/enums';

describe('TeamsService notifications', () => {
  it('does not create a team membership for a team outside the organization', async () => {
    const findTeam = vi.fn().mockResolvedValue(null);
    const upsert = vi.fn();
    const service = new TeamsService(
      {
        supportTeam: { findFirst: findTeam },
        membership: { findFirst: vi.fn().mockResolvedValue({ id: 'membership' }) },
        teamMember: { upsert },
      } as never,
      { send: vi.fn() } as never,
      {} as never,
    );
    await expect(service.addMember('org-a', 'team-b', 'user-a')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(findTeam).toHaveBeenCalledWith({
      where: { organizationId: 'org-a', id: 'team-b' },
      select: { id: true },
    });
    expect(upsert).not.toHaveBeenCalled();
  });

  it('does not reveal typing state for a ticket outside an assigned Agent scope', async () => {
    const findTicket = vi.fn().mockResolvedValue(null);
    const setTyping = vi.fn();
    const service = new TeamsService(
      { ticket: { findFirst: findTicket } } as never,
      { send: vi.fn() } as never,
      { setTyping } as never,
    );
    await expect(
      service.setTyping('org-a', 'ticket-b', 'agent-a', OrganizationRole.AGENT, true),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(findTicket).toHaveBeenCalledWith({
      where: {
        organizationId: 'org-a',
        id: 'ticket-b',
        assignee: { is: { userId: 'agent-a' } },
      },
      select: { id: true },
    });
    expect(setTyping).not.toHaveBeenCalled();
  });

  it('scopes in-app notices and email deduplication to organization and recipient', async () => {
    const notificationUpsert = vi.fn().mockResolvedValue({ id: 'notice' });
    const emailUpsert = vi.fn().mockResolvedValue({ id: 'delivery' });
    const service = new TeamsService(
      {
        inAppNotification: { upsert: notificationUpsert },
        notificationPreference: { findUnique: vi.fn().mockResolvedValue(null) },
        membership: {
          findFirst: vi.fn().mockResolvedValue({ user: { email: 'agent@example.test' } }),
        },
        emailDelivery: { upsert: emailUpsert },
      } as never,
      { send: vi.fn() } as never,
      {} as never,
    );
    await service.notify({
      organizationId: 'org-a',
      userId: 'user-a',
      kind: 'ASSIGNED',
      title: 'Assigned',
      body: 'A ticket was assigned.',
      resourceId: 'ticket',
      dedupeKey: 'assignment:event-a',
    });
    expect(notificationUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          organizationId_userId_dedupeKey: {
            organizationId: 'org-a',
            userId: 'user-a',
            dedupeKey: 'assignment:event-a',
          },
        },
      }),
    );
    expect(emailUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          organizationId_userId_dedupeKey: {
            organizationId: 'org-a',
            userId: 'user-a',
            dedupeKey: 'assignment:event-a',
          },
        },
      }),
    );
  });

  it('records failed email attempts with bounded retry state instead of leaking error content', async () => {
    const deliveryUpdate = vi.fn().mockResolvedValue(undefined);
    const deliveryUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
    const service = new TeamsService(
      {
        emailDelivery: {
          updateMany: deliveryUpdateMany,
          findMany: vi.fn().mockResolvedValue([
            {
              id: 'delivery',
              status: 'PENDING',
              attempt: 0,
              to: 'a@example.test',
              subject: 'Update',
              text: 'Update',
              html: '<p>Update</p>',
            },
          ]),
          update: deliveryUpdate,
        },
      } as never,
      { send: vi.fn().mockRejectedValue(new Error('secret provider response')) } as never,
      {} as never,
    );
    await service.processEmailQueue(new Date('2026-01-01T00:00:00.000Z'));
    expect(deliveryUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'delivery' },
        data: expect.objectContaining({
          status: 'FAILED',
          failureReason: 'Error',
          nextAttemptAt: new Date('2026-01-01T00:01:00.000Z'),
        }),
      }),
    );
  });

  it('recovers stale email workers and only selects deliveries below the five-attempt cap', async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const findMany = vi.fn().mockResolvedValue([]);
    const service = new TeamsService(
      { emailDelivery: { updateMany, findMany } } as never,
      { send: vi.fn() } as never,
      {} as never,
    );
    const now = new Date('2026-01-01T00:10:00.000Z');
    await service.processEmailQueue(now);
    expect(updateMany).toHaveBeenCalledWith({
      where: { status: 'SENDING', updatedAt: { lt: new Date('2026-01-01T00:05:00.000Z') } },
      data: {
        status: 'FAILED',
        failureReason: 'WORKER_INTERRUPTED',
        nextAttemptAt: now,
      },
    });
    expect(findMany).toHaveBeenCalledWith({
      where: {
        status: { in: ['PENDING', 'FAILED'] },
        attempt: { lt: 5 },
        nextAttemptAt: { lte: now },
      },
      orderBy: [{ nextAttemptAt: 'asc' }, { id: 'asc' }],
      take: 50,
    });
  });

  it('marks notifications read only inside the current recipient and organization scope', async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const service = new TeamsService(
      { inAppNotification: { updateMany } } as never,
      { send: vi.fn() } as never,
      {} as never,
    );
    await service.markRead('org-a', 'user-a', 'notice-a');
    expect(updateMany).toHaveBeenCalledWith({
      where: { organizationId: 'org-a', userId: 'user-a', id: 'notice-a', readAt: null },
      data: { readAt: expect.any(Date) },
    });
  });
});
