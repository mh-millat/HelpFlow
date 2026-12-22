import { describe, expect, it } from 'vitest';
import { addBusinessMinutes, chooseRoute } from '../src/sla/sla.service';

describe('SLA business-time calculations', () => {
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
