import { describe, expect, it, vi } from 'vitest';
import { TeamsService } from '../src/teams/teams.service';

describe('TeamsService notifications', () => {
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
