import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

const DAY = 86_400_000;
export function localDateStartUtc(date: string, timezone: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date))
    throw new BadRequestException('Dates must use YYYY-MM-DD.');
  const [year, month, day] = date.split('-').map(Number);
  const target = Date.UTC(year, month - 1, day);
  if (new Date(target).toISOString().slice(0, 10) !== date)
    throw new BadRequestException('Date does not exist.');
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  let candidate = target;
  for (let pass = 0; pass < 4; pass++) {
    const parts = Object.fromEntries(
      formatter.formatToParts(candidate).map((part) => [part.type, part.value]),
    );
    const observed = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second),
    );
    const delta = target - observed;
    candidate += delta;
    if (!delta) break;
  }
  return new Date(candidate);
}

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(organizationId: string, from: string, to: string) {
    let timezone = 'UTC';
    const settings = await this.prisma.organizationSlaSettings.findUnique({
      where: { organizationId },
      select: { timezone: true },
    });
    if (settings) timezone = settings.timezone;
    let start: Date;
    let end: Date;
    try {
      start = localDateStartUtc(from, timezone);
      const [year, month, day] = to.split('-').map(Number);
      const nextDay = new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
      end = localDateStartUtc(nextDay, timezone);
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new BadRequestException('Date or organization timezone is invalid.');
    }
    const [fromYear, fromMonth, fromDay] = from.split('-').map(Number);
    const [toYear, toMonth, toDay] = to.split('-').map(Number);
    const dayDifference = Math.round(
      (Date.UTC(toYear, toMonth - 1, toDay) - Date.UTC(fromYear, fromMonth - 1, fromDay)) / DAY,
    );
    if (end <= start || dayDifference < 0 || dayDifference > 30)
      throw new BadRequestException('Choose a valid date range of at most 31 days.');
    const days = dayDifference;
    const tickets = await this.prisma.ticket.findMany({
      where: { organizationId, createdAt: { gte: start, lt: end } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: 10_001,
      select: { id: true, createdAt: true, status: true },
    });
    if (tickets.length > 10_000)
      throw new BadRequestException(
        'This range contains over 10,000 tickets; choose a shorter range.',
      );
    const slas = await this.prisma.ticketSla.findMany({
      where: { organizationId, ticketId: { in: tickets.map((ticket) => ticket.id) } },
      take: 10_000,
      select: {
        status: true,
        firstRespondedAt: true,
        resolvedAt: true,
        ticket: { select: { createdAt: true } },
      },
    });
    const resolvedTicketSlas = await this.prisma.ticketSla.findMany({
      where: { organizationId, resolvedAt: { gte: start, lt: end } },
      orderBy: [{ resolvedAt: 'asc' }, { ticketId: 'asc' }],
      take: 10_001,
      select: { ticketId: true, resolvedAt: true },
    });
    if (resolvedTicketSlas.length > 10_000)
      throw new BadRequestException(
        'This range contains over 10,000 resolved tickets; choose a shorter range.',
      );
    const satisfaction = resolvedTicketSlas.length
      ? await this.prisma.ticketSatisfaction.findMany({
          where: {
            organizationId,
            ticketId: { in: resolvedTicketSlas.map((ticket) => ticket.ticketId) },
          },
          orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }],
          take: 10_001,
          select: { ticketId: true, score: true },
        })
      : [];
    if (satisfaction.length > 10_000)
      throw new BadRequestException(
        'This range contains over 10,000 satisfaction responses; choose a shorter range.',
      );
    const responses = slas.flatMap((sla) =>
      sla.firstRespondedAt
        ? [(sla.firstRespondedAt.getTime() - sla.ticket.createdAt.getTime()) / 60_000]
        : [],
    );
    const resolutions = slas.flatMap((sla) =>
      sla.resolvedAt ? [(sla.resolvedAt.getTime() - sla.ticket.createdAt.getTime()) / 60_000] : [],
    );
    const formatDay = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const createdByDay = new Map<string, number>();
    const resolvedByDay = new Map<string, number>();
    const satisfactionByTicket = new Map(
      satisfaction.map((response) => [response.ticketId, response.score]),
    );
    const satisfactionByDay = new Map<string, number[]>();
    for (const ticket of tickets) {
      const date = formatDay.format(ticket.createdAt);
      createdByDay.set(date, (createdByDay.get(date) ?? 0) + 1);
    }
    for (const sla of slas)
      if (sla.resolvedAt) {
        const date = formatDay.format(sla.resolvedAt);
        resolvedByDay.set(date, (resolvedByDay.get(date) ?? 0) + 1);
      }
    for (const sla of resolvedTicketSlas) {
      const score = satisfactionByTicket.get(sla.ticketId);
      if (score === undefined || !sla.resolvedAt) continue;
      const date = formatDay.format(sla.resolvedAt);
      satisfactionByDay.set(date, [...(satisfactionByDay.get(date) ?? []), score]);
    }
    const series = Array.from({ length: days + 1 }, (_, index) => {
      const date = new Date(
        Date.UTC(
          Number(from.slice(0, 4)),
          Number(from.slice(5, 7)) - 1,
          Number(from.slice(8, 10)) + index,
        ),
      )
        .toISOString()
        .slice(0, 10);
      const dailyRatings = satisfactionByDay.get(date) ?? [];
      return {
        date,
        created: createdByDay.get(date) ?? 0,
        resolved: resolvedByDay.get(date) ?? 0,
        csatResponses: dailyRatings.length,
        csatAverageScore: mean(dailyRatings),
      };
    });
    return {
      from,
      to,
      timezone,
      metrics: {
        createdTickets: tickets.length,
        currentlyResolved: tickets.filter((ticket) => ticket.status === 'RESOLVED').length,
        openAtQueryTime: tickets.filter((ticket) => ticket.status !== 'RESOLVED').length,
        breachedSla: slas.filter((sla) => sla.status === 'BREACHED').length,
        averageFirstResponseMinutes: average(responses),
        averageResolutionMinutes: average(resolutions),
        csatResponses: satisfaction.length,
        averageCsatScore: mean(satisfaction.map((response) => response.score)),
        positiveCsatResponses: satisfaction.filter((response) => response.score >= 4).length,
        csatEligibleResolvedTickets: resolvedTicketSlas.length,
        csatResponseRatePercent: resolvedTicketSlas.length
          ? Math.round((satisfaction.length / resolvedTicketSlas.length) * 10_000) / 100
          : null,
      },
      series,
      metricDefinitions: {
        createdTickets:
          'Count of tickets created in [from local midnight, day after to local midnight).',
        currentlyResolved:
          'Created-in-range tickets whose current status is RESOLVED at query time.',
        openAtQueryTime:
          'Created-in-range tickets whose current status is OPEN or PENDING at query time.',
        breachedSla: 'Tracked created-in-range tickets currently in BREACHED state.',
        averageFirstResponseMinutes:
          'Mean firstRespondedAt minus ticket.createdAt for tracked tickets with a first response.',
        averageResolutionMinutes:
          'Mean resolvedAt minus ticket.createdAt for tracked tickets currently marked resolved.',
        csatResponses:
          'Count of rated tickets whose current SLA resolvedAt falls in the selected local-date interval; ratings may have been submitted after resolution.',
        averageCsatScore:
          'Arithmetic mean, rounded to two decimal places, of 1-to-5 ratings for tickets resolved in the selected interval; null when no ratings exist.',
        positiveCsatResponses:
          'Count of ratings with score 4 or 5 for tickets resolved in the selected interval.',
        csatEligibleResolvedTickets:
          'Count of tracked tickets whose current SLA resolvedAt falls in the selected local-date interval.',
        csatResponseRatePercent:
          'Rated eligible resolved tickets divided by eligible resolved tickets, times 100; null when there are no eligible resolved tickets.',
      },
    };
  }
}

function average(values: number[]) {
  return values.length
    ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)
    : null;
}

function mean(values: number[]) {
  return values.length
    ? Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 100) / 100
    : null;
}
