import { describe, expect, it } from 'vitest';
import {
  addBusinessMinutes,
  chooseRoute,
  isBusinessOpen,
  routingPolicyAllowsTicket,
} from '../src/sla/sla.service';
import { SlaService } from '../src/sla/sla.service';
import { vi } from 'vitest';

describe('SLA business-time calculations', () => {
  it('routes only during configured local business hours and treats an empty schedule as 24/7', () => {
    const mondayMorning = new Date('2026-01-05T03:30:00.000Z'); // 09:30 Asia/Dhaka
    const mondayEvening = new Date('2026-01-05T12:30:00.000Z'); // 18:30 Asia/Dhaka
    const schedule = { '1': { start: '09:00', end: '17:00' } };
    expect(isBusinessOpen(mondayMorning, 'Asia/Dhaka', schedule)).toBe(true);
    expect(isBusinessOpen(mondayEvening, 'Asia/Dhaka', schedule)).toBe(false);
    expect(isBusinessOpen(mondayEvening, 'Asia/Dhaka', {})).toBe(true);
  });

  it('enforces configured channel, priority, and business-hour routing constraints', () => {
    const policy = {
      channels: ['PORTAL'],
      priorities: ['HIGH', 'URGENT'],
      businessHoursOnly: true,
    };
    expect(routingPolicyAllowsTicket({ channel: 'PORTAL', priority: 'HIGH' }, policy, true)).toBe(
      true,
    );
    expect(routingPolicyAllowsTicket({ channel: 'STAFF', priority: 'HIGH' }, policy, true)).toBe(
      false,
    );
    expect(routingPolicyAllowsTicket({ channel: 'PORTAL', priority: 'LOW' }, policy, true)).toBe(
      false,
    );
    expect(routingPolicyAllowsTicket({ channel: 'PORTAL', priority: 'HIGH' }, policy, false)).toBe(
      false,
    );
  });

  it('adds business minutes inside the organization weekly schedule', () => {
    const start = new Date('2026-01-05T03:00:00.000Z'); // Monday 09:00 Asia/Dhaka
    const result = addBusinessMinutes(start, 60, 'Asia/Dhaka', {
      '1': { start: '09:00', end: '17:00' },
    });
    expect(result.toISOString()).toBe('2026-01-05T04:00:00.000Z');
  });

  it('skips closed time and continues in the next configured local day', () => {
    const start = new Date('2026-01-05T16:00:00.000Z'); // Monday 16:00 UTC
    const result = addBusinessMinutes(start, 120, 'UTC', {
      '1': { start: '09:00', end: '17:00' },
      '2': { start: '09:00', end: '17:00' },
    });
    expect(result.toISOString()).toBe('2026-01-06T10:00:00.000Z');
  });

  it('uses UTC instants while respecting a DST transition in the configured timezone', () => {
    const start = new Date('2026-03-08T06:30:00.000Z');
    const result = addBusinessMinutes(start, 120, 'America/New_York', {
      '0': { start: '00:00', end: '04:00' },
    });
    expect(result.toISOString()).toBe('2026-03-15T04:30:00.000Z');
  });

  it('routes only within capacity and matching skill/language, then breaks ties deterministically', () => {
    const result = chooseRoute({ category: 'BILLING', language: 'en' }, [
      {
        userId: 'b',
        capacity: 2,
        activeCount: 0,
        skills: ['BILLING'],
        languages: ['en'],
        active: true,
      },
      {
        userId: 'a',
        capacity: 2,
        activeCount: 0,
        skills: ['BILLING'],
        languages: ['en'],
        active: true,
      },
      {
        userId: 'c',
        capacity: 1,
        activeCount: 1,
        skills: ['BILLING'],
        languages: ['en'],
        active: true,
      },
      {
        userId: 'd',
        capacity: 2,
        activeCount: 0,
        skills: ['TECHNICAL'],
        languages: ['en'],
        active: true,
      },
    ]);
    expect(result?.userId).toBe('a');
  });

  it('falls back when no active capacity matches the ticket language', () => {
    expect(
      chooseRoute({ category: 'OTHER', language: 'bn' }, [
        { userId: 'a', capacity: 1, activeCount: 0, skills: [], languages: ['en'], active: true },
      ]),
    ).toBeNull();
  });

  it('cycles eligible Agents in stable user-ID order for round-robin routing', () => {
    const candidates = [
      { userId: 'c', capacity: 2, activeCount: 0, skills: [], languages: [], active: true },
      { userId: 'a', capacity: 2, activeCount: 1, skills: [], languages: [], active: true },
      { userId: 'b', capacity: 2, activeCount: 0, skills: [], languages: [], active: true },
    ];
    expect(
      chooseRoute({ category: 'OTHER', language: null }, candidates, 'ROUND_ROBIN', 'a')?.userId,
    ).toBe('b');
    expect(
      chooseRoute({ category: 'OTHER', language: null }, candidates, 'ROUND_ROBIN', 'c')?.userId,
    ).toBe('a');
  });
});

describe('SLA scan transitions', () => {
  it('does not emit duplicate events or escalation after a conditional update loses a race', async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 0 });
    const createEvent = vi.fn();
    const service = new SlaService(
      {
        slaPolicy: { findMany: vi.fn().mockResolvedValue([{ id: 'policy-1', warningMinutes: 5 }]) },
        ticketSla: {
          findMany: vi.fn().mockResolvedValue([
            {
              organizationId: 'org-1',
              ticketId: 'ticket-1',
              status: 'ON_TRACK',
              resolutionDueAt: new Date('2026-01-01T00:04:00Z'),
              firstResponseDueAt: new Date('2026-01-01T02:00:00Z'),
              firstRespondedAt: new Date('2025-12-31T23:00:00Z'),
              warningAt: null,
              escalatedAt: null,
            },
          ]),
          updateMany,
        },
        ticketEvent: { create: createEvent },
      } as never,
      {} as never,
    );
    await service.scan(new Date('2026-01-01T00:00:00Z'));
    expect(updateMany).toHaveBeenCalledOnce();
    expect(createEvent).not.toHaveBeenCalled();
  });

  it('records one breach event and an explicit no-supervisor fallback', async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const createEvent = vi.fn().mockResolvedValue({});
    const createHistory = vi.fn().mockResolvedValue({});
    const service = new SlaService(
      {
        slaPolicy: { findMany: vi.fn().mockResolvedValue([{ id: 'policy-1', warningMinutes: 0 }]) },
        ticketSla: {
          findMany: vi.fn().mockResolvedValue([
            {
              organizationId: 'org-1',
              ticketId: 'ticket-1',
              status: 'ON_TRACK',
              resolutionDueAt: new Date('2025-12-31T23:59:00Z'),
              firstResponseDueAt: new Date('2026-01-01T02:00:00Z'),
              firstRespondedAt: new Date('2025-12-31T23:00:00Z'),
              warningAt: null,
              escalatedAt: null,
            },
          ]),
          updateMany,
        },
        ticketEvent: { create: createEvent },
        membership: { findMany: vi.fn().mockResolvedValue([]) },
        assignmentHistory: { create: createHistory },
      } as never,
      {} as never,
    );
    await service.scan(new Date('2026-01-01T00:00:00Z'));
    expect(createEvent).toHaveBeenCalledOnce();
    expect(createHistory).toHaveBeenCalledWith({
      data: { organizationId: 'org-1', ticketId: 'ticket-1', reason: 'SLA_BREACH_NO_SUPERVISOR' },
    });
    expect(updateMany).toHaveBeenCalledTimes(2);
  });
});
