import { describe, expect, it, vi } from 'vitest';
import {
  validateWebhookUrl,
  verifyWebhookSignature,
  webhookSignature,
  WebhooksService,
} from '../src/webhooks/webhooks.service';

describe('signed webhook security', () => {
  it('verifies signed raw bodies and rejects tampering or stale timestamps', () => {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = webhookSignature('secret', timestamp, '{"id":"event-1"}');
    expect(verifyWebhookSignature('secret', timestamp, '{"id":"event-1"}', signature)).toBe(true);
    expect(verifyWebhookSignature('secret', timestamp, '{"id":"event-2"}', signature)).toBe(false);
    expect(
      verifyWebhookSignature(
        'secret',
        String(Number(timestamp) - 600),
        '{"id":"event-1"}',
        signature,
      ),
    ).toBe(false);
  });

  it('rejects insecure, credential-bearing and local endpoint URLs', () => {
    expect(() => validateWebhookUrl('http://example.com/hook')).toThrow();
    expect(() => validateWebhookUrl('https://user:pass@example.com/hook')).toThrow();
    expect(() => validateWebhookUrl('https://127.0.0.1/hook')).toThrow();
    expect(() => validateWebhookUrl('https://service.local/hook')).toThrow();
    expect(validateWebhookUrl('https://hooks.example.com/events')).toBe(
      'https://hooks.example.com/events',
    );
  });

  it('encrypts signing secrets at rest and never includes them in subscription output', async () => {
    const originalKey = process.env.WEBHOOK_ENCRYPTION_KEY;
    process.env.WEBHOOK_ENCRYPTION_KEY = '12'.repeat(32);
    try {
      const create = vi.fn().mockImplementation(({ data }) => ({
        id: 'wh-1',
        name: data.name,
        endpointUrl: data.endpointUrl,
        events: data.events,
        active: data.active,
        createdAt: new Date(),
      }));
      const service = new WebhooksService({ webhookSubscription: { create } } as never);
      const result = await service.create(
        'org-a',
        'ticket receiver',
        'https://hooks.example.com/events',
        ['ticket.created'],
      );
      expect(result.signingSecret).toMatch(/^whsec_/);
      expect(create.mock.calls[0][0].data.secretCipher).not.toEqual(
        Buffer.from(result.signingSecret),
      );
      expect(result.subscription).not.toHaveProperty('secretCipher');
    } finally {
      if (originalKey === undefined) delete process.env.WEBHOOK_ENCRYPTION_KEY;
      else process.env.WEBHOOK_ENCRYPTION_KEY = originalKey;
    }
  });

  it('queues subscribed events with tenant-bound idempotency in the caller transaction', async () => {
    const findMany = vi.fn().mockResolvedValue([{ id: 'hook-a' }]);
    const createMany = vi.fn().mockResolvedValue({ count: 1 });
    const tx = { webhookSubscription: { findMany }, webhookDelivery: { createMany } };
    const prisma = {
      $transaction: (operation: (transaction: typeof tx) => unknown) => operation(tx),
    };
    const service = new WebhooksService(prisma as never);
    await expect(
      service.dispatch('org-a', 'ticket.created', 'evt-a', { ticketId: 't-1' }),
    ).resolves.toEqual({ queued: 1 });
    expect(findMany).toHaveBeenCalledWith({
      where: { organizationId: 'org-a', active: true, events: { has: 'ticket.created' } },
      select: { id: true },
    });
    expect(createMany).toHaveBeenCalledWith({
      data: [
        {
          organizationId: 'org-a',
          subscriptionId: 'hook-a',
          eventName: 'ticket.created',
          eventKey: 'evt-a',
          payload: { ticketId: 't-1' },
        },
      ],
      skipDuplicates: true,
    });
  });
});
