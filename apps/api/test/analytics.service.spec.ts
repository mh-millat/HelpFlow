import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AnalyticsService, localDateStartUtc } from '../src/analytics/analytics.service';

describe('analytics reporting definitions and timezone boundaries', () => {
  it('converts organization local midnight to the correct UTC boundary', () => {
    expect(localDateStartUtc('2026-01-01', 'Asia/Dhaka').toISOString()).toBe(
      '2025-12-31T18:00:00.000Z',
    );
    expect(localDateStartUtc('2026-03-08', 'America/New_York').toISOString()).toBe(
      '2026-03-08T05:00:00.000Z',
    );
  });

  it('rejects impossible local dates', () => {
    expect(() => localDateStartUtc('2026-02-31', 'UTC')).toThrow(BadRequestException);
  });

  it('calculates summary metrics from tenant-scoped ticket and SLA records', async () => {
    const tickets = [
      { id: 't1', createdAt: new Date('2026-01-01T10:00:00Z'), status: 'RESOLVED' },
      { id: 't2', createdAt: new Date('2026-01-02T10:00:00Z'), status: 'OPEN' },
    ];
    const sla = [
      {
        status: 'BREACHED',
        firstRespondedAt: new Date('2026-01-01T11:00:00Z'),
        resolvedAt: new Date('2026-01-01T14:00:00Z'),
        ticket: { createdAt: tickets[0].createdAt },
      },
      {
        status: 'ON_TRACK',
        firstRespondedAt: null,
        resolvedAt: null,
        ticket: { createdAt: tickets[1].createdAt },
      },
    ];
    const ticketFindMany = vi.fn().mockResolvedValue(tickets);
    const slaFindMany = vi
      .fn()
      .mockResolvedValueOnce(sla)
      .mockResolvedValueOnce([{ ticketId: 't1', resolvedAt: sla[0].resolvedAt }]);
    const satisfactionFindMany = vi.fn().mockResolvedValue([{ ticketId: 't1', score: 4 }]);
    const service = new AnalyticsService({
      organizationSlaSettings: { findUnique: vi.fn().mockResolvedValue({ timezone: 'UTC' }) },
      ticket: { findMany: ticketFindMany },
      ticketSla: { findMany: slaFindMany },
      ticketSatisfaction: { findMany: satisfactionFindMany },
    } as never);
    const result = await service.summary('org-a', '2026-01-01', '2026-01-02');
    expect(ticketFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          organizationId: 'org-a',
          createdAt: {
            gte: new Date('2026-01-01T00:00:00.000Z'),
            lt: new Date('2026-01-03T00:00:00.000Z'),
          },
        },
      }),
    );
    expect(result.metrics).toEqual({
      createdTickets: 2,
      currentlyResolved: 1,
      openAtQueryTime: 1,
      breachedSla: 1,
      averageFirstResponseMinutes: 60,
      averageResolutionMinutes: 240,
      csatResponses: 1,
      averageCsatScore: 4,
      positiveCsatResponses: 1,
      csatEligibleResolvedTickets: 1,
      csatResponseRatePercent: 100,
    });
    expect(result.series).toEqual([
      { date: '2026-01-01', created: 1, resolved: 1, csatResponses: 1, csatAverageScore: 4 },
      { date: '2026-01-02', created: 1, resolved: 0, csatResponses: 0, csatAverageScore: null },
    ]);
    expect(result.metricDefinitions).toHaveProperty('averageFirstResponseMinutes');
    expect(result.metricDefinitions).toHaveProperty('averageCsatScore');
    expect(result.metricDefinitions).toHaveProperty('csatResponseRatePercent');
  });
});
