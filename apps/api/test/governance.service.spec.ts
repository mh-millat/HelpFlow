import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { GovernanceService } from '../src/governance/governance.service';

describe('tenant-scoped audit search and export', () => {
  it('always includes organization scope in search', async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const service = new GovernanceService({ auditEvent: { findMany } } as never);
    await service.search('org-a', { q: 'ticket' });
    expect(findMany.mock.calls[0][0].where).toMatchObject({
      organizationId: 'org-a',
      OR: expect.any(Array),
    });
  });
  it('escapes CSV cells and includes only explicit audit metadata', async () => {
    const findMany = vi.fn().mockResolvedValue([
      {
        id: 'event-a',
        actorUserId: 'user-a',
        action: 'org,"updated"',
        targetType: 'org',
        targetId: null,
        createdAt: new Date('2026-01-01T00:00:00Z'),
      },
    ]);
    const service = new GovernanceService({
      auditEvent: { count: vi.fn().mockResolvedValue(1), findMany },
    } as never);
    const csv = await service.exportCsv('org-a', {});
    expect(csv).toContain('"org,""updated"""');
    expect(csv).not.toContain('password');
  });
  it('neutralizes spreadsheet formulas in exported metadata', async () => {
    const findMany = vi.fn().mockResolvedValue([
      {
        id: '=HYPERLINK("https://attacker.invalid")',
        actorUserId: null,
        action: '+cmd|payload',
        targetType: 'audit',
        targetId: '-1+2',
        createdAt: new Date('2026-01-01T00:00:00Z'),
      },
    ]);
    const service = new GovernanceService({
      auditEvent: { count: vi.fn().mockResolvedValue(1), findMany },
    } as never);
    const csv = await service.exportCsv('org-a', {});
    expect(csv).toContain('"\'=HYPERLINK(');
    expect(csv).toContain('"\'+cmd|payload"');
    expect(csv).toContain('"\'-1+2"');
  });
  it('rejects reversed ranges and oversized exports', async () => {
    const count = vi.fn().mockResolvedValue(10_001);
    const service = new GovernanceService({ auditEvent: { count, findMany: vi.fn() } } as never);
    await expect(
      service.search('org-a', { from: '2026-02-02T00:00:00Z', to: '2026-02-01T00:00:00Z' }),
    ).rejects.toThrow(BadRequestException);
    await expect(service.exportCsv('org-a', {})).rejects.toThrow(BadRequestException);
  });
  it('stores tenant retention settings without defaulting periods and sweeps only configured categories', async () => {
    const upsert = vi.fn().mockResolvedValue({
      organizationId: 'org-a',
      aiSessionDays: 30,
      resolvedTicketDays: null,
      auditEventDays: null,
    });
    const aiSessionDeleteMany = vi.fn().mockResolvedValue({ count: 1 });
    const ticketDeleteMany = vi.fn().mockResolvedValue({ count: 0 });
    const auditDeleteMany = vi.fn().mockResolvedValue({ count: 0 });
    const auditCreate = vi.fn().mockResolvedValue({});
    const tx = { organizationRetentionPolicy: { upsert }, auditEvent: { create: auditCreate } };
    const service = new GovernanceService({
      $transaction: (operation: (transaction: typeof tx) => unknown) => operation(tx),
      organizationRetentionPolicy: {
        upsert,
        findMany: vi.fn().mockResolvedValue([
          {
            organizationId: 'org-a',
            aiSessionDays: 30,
            resolvedTicketDays: null,
            auditEventDays: null,
          },
        ]),
      },
      aiSession: { deleteMany: aiSessionDeleteMany },
      ticket: { deleteMany: ticketDeleteMany },
      auditEvent: { deleteMany: auditDeleteMany, create: auditCreate },
    } as never);
    await service.updateRetention('org-a', 'owner-a', {
      aiSessionDays: 30,
      resolvedTicketDays: null,
    });
    expect(upsert.mock.calls[0][0].where).toEqual({ organizationId: 'org-a' });
    expect(auditCreate.mock.calls[0][0].data).toMatchObject({
      organizationId: 'org-a',
      actorUserId: 'owner-a',
    });
    await service.sweepRetention();
    expect(aiSessionDeleteMany.mock.calls[0][0].where.organizationId).toBe('org-a');
    expect(ticketDeleteMany).not.toHaveBeenCalled();
    expect(auditDeleteMany).not.toHaveBeenCalled();
  });
});
