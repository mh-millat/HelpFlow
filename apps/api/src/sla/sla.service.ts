import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { TeamsService } from '../teams/teams.service';

type WeeklySchedule = Record<string, { start: string; end: string }>;
export type RoutingCandidate = {
  userId: string;
  capacity: number;
  activeCount: number;
  skills: string[];
  languages: string[];
  active: boolean;
};

export type RoutingStrategy = 'LEAST_ACTIVE' | 'ROUND_ROBIN';

export function chooseRoute(
  ticket: { category: string; language: string | null },
  candidates: RoutingCandidate[],
  strategy: RoutingStrategy = 'LEAST_ACTIVE',
  lastAssignedUserId?: string | null,
) {
  const eligible = candidates
    .filter(
      (candidate) =>
        candidate.active &&
        candidate.activeCount < candidate.capacity &&
        (!candidate.skills.length || candidate.skills.includes(ticket.category)) &&
        (!ticket.language ||
          !candidate.languages.length ||
          candidate.languages.includes(ticket.language)),
    )
    .sort(
      (a, b) =>
        a.activeCount / a.capacity - b.activeCount / b.capacity || a.userId.localeCompare(b.userId),
    );
  if (strategy === 'ROUND_ROBIN') {
    const stable = [...eligible].sort((a, b) => a.userId.localeCompare(b.userId));
    const last = stable.findIndex((candidate) => candidate.userId === lastAssignedUserId);
    return stable.length ? stable[(last + 1) % stable.length] : null;
  }
  return eligible[0] ?? null;
}

export function addBusinessMinutes(
  start: Date,
  minutes: number,
  timezone: string,
  schedule: WeeklySchedule,
): Date {
  if (!Number.isInteger(minutes) || minutes < 0)
    throw new BadRequestException('Business minutes must be a non-negative integer.');
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone }).format(start);
  } catch {
    throw new BadRequestException('Invalid organization timezone.');
  }
  if (!Object.keys(schedule).length) return new Date(start.getTime() + minutes * 60_000);
  let cursor = new Date(start);
  let remaining = minutes;
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  for (let checked = 0; remaining > 0 && checked < 60 * 24 * 366; checked++) {
    const parts = Object.fromEntries(
      formatter.formatToParts(cursor).map((part) => [part.type, part.value]),
    );
    const day =
      (
        { Mon: '1', Tue: '2', Wed: '3', Thu: '4', Fri: '5', Sat: '6', Sun: '0' } as Record<
          string,
          string
        >
      )[parts.weekday ?? ''] ?? '';
    const hours = schedule[day];
    const hhmm = `${parts.hour}:${parts.minute}`;
    if (hours && hhmm >= hours.start && hhmm < hours.end) remaining--;
    cursor = new Date(cursor.getTime() + 60_000);
  }
  if (remaining)
    throw new BadRequestException('SLA deadline is outside supported schedule horizon.');
  return cursor;
}

export function isBusinessOpen(at: Date, timezone: string, schedule: WeeklySchedule) {
  if (!Object.keys(schedule).length) return true;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(at)
      .map((part) => [part.type, part.value]),
  );
  const day = (
    { Sun: '0', Mon: '1', Tue: '2', Wed: '3', Thu: '4', Fri: '5', Sat: '6' } as Record<
      string,
      string
    >
  )[parts.weekday ?? ''];
  const hours = day ? schedule[day] : undefined;
  const time = `${parts.hour}:${parts.minute}`;
  return Boolean(hours && time >= hours.start && time < hours.end);
}

export function routingPolicyAllowsTicket(
  ticket: { channel: string; priority: string },
  policy: { channels?: string[]; priorities?: string[]; businessHoursOnly?: boolean },
  businessHoursOpen: boolean,
) {
  return (
    (!policy.channels?.length || policy.channels.includes(ticket.channel)) &&
    (!policy.priorities?.length || policy.priorities.includes(ticket.priority)) &&
    (!policy.businessHoursOnly || businessHoursOpen)
  );
}

@Injectable()
export class SlaService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SlaService.name);
  private timer?: NodeJS.Timeout;
  constructor(
    private readonly prisma: PrismaService,
    private readonly teams: TeamsService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      void this.scan().catch((error: unknown) =>
        this.logger.error(`SLA scan failed: ${error instanceof Error ? error.name : 'unknown'}`),
      );
    }, 60_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async getSettings(organizationId: string) {
    return this.prisma.organizationSlaSettings.upsert({
      where: { organizationId },
      create: { organizationId, timezone: 'UTC', weeklySchedule: {} },
      update: {},
    });
  }

  async updateSettings(
    organizationId: string,
    input: {
      timezone: string;
      weeklySchedule: WeeklySchedule;
      routingStrategy?: RoutingStrategy;
      routingPolicy?: {
        teamId?: string;
        channels?: string[];
        priorities?: string[];
        businessHoursOnly?: boolean;
      };
    },
  ) {
    try {
      new Intl.DateTimeFormat('en', { timeZone: input.timezone }).format();
    } catch {
      throw new BadRequestException('Invalid IANA timezone.');
    }
    if (
      Object.keys(input.weeklySchedule).some(
        (day) =>
          !/^[0-6]$/.test(day) ||
          !input.weeklySchedule[day] ||
          !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.weeklySchedule[day].start) ||
          !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.weeklySchedule[day].end) ||
          input.weeklySchedule[day].start >= input.weeklySchedule[day].end,
      )
    )
      throw new BadRequestException(
        'Weekly hours must use day numbers 0–6 and ascending HH:mm ranges.',
      );
    if (input.routingPolicy?.teamId) {
      const team = await this.prisma.supportTeam.findFirst({
        where: { organizationId, id: input.routingPolicy.teamId },
        select: { id: true },
      });
      if (!team) throw new BadRequestException('Routing team must belong to this organization.');
    }
    const settings = await this.prisma.organizationSlaSettings.upsert({
      where: { organizationId },
      create: {
        organizationId,
        timezone: input.timezone,
        weeklySchedule: input.weeklySchedule as Prisma.InputJsonValue,
        routingStrategy: input.routingStrategy ?? 'LEAST_ACTIVE',
        routingPolicy: (input.routingPolicy ?? {}) as Prisma.InputJsonValue,
      },
      update: {
        timezone: input.timezone,
        weeklySchedule: input.weeklySchedule as Prisma.InputJsonValue,
        routingStrategy: input.routingStrategy ?? 'LEAST_ACTIVE',
        routingPolicy: (input.routingPolicy ?? {}) as Prisma.InputJsonValue,
      },
    });
    const open = await this.prisma.ticketSla.findMany({
      where: {
        organizationId,
        status: { in: ['ON_TRACK', 'WARNING'] },
        firstRespondedAt: null,
        resolvedAt: null,
      },
      include: { policy: true },
    });
    await Promise.all(
      open.map((sla) => this.recalculate(organizationId, sla.ticketId, sla.policy, settings)),
    );
    return settings;
  }

  async policies(organizationId: string) {
    return this.prisma.slaPolicy.findMany({
      where: { organizationId },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
    });
  }

  async createPolicy(
    organizationId: string,
    input: {
      name: string;
      firstResponseMinutes: number;
      resolutionMinutes: number;
      warningMinutes: number;
      enabled: boolean;
    },
  ) {
    if (
      !Number.isInteger(input.firstResponseMinutes) ||
      input.firstResponseMinutes < 1 ||
      !Number.isInteger(input.resolutionMinutes) ||
      input.resolutionMinutes < 1 ||
      !Number.isInteger(input.warningMinutes) ||
      input.warningMinutes < 0
    )
      throw new BadRequestException(
        'SLA targets must be whole non-negative minutes and targets must be positive.',
      );
    return this.prisma.slaPolicy.create({
      data: { organizationId, ...input, name: input.name.trim() },
    });
  }

  async onTicketCreated(organizationId: string, ticketId: string) {
    await this.assignNext(organizationId, ticketId);
    const policy = await this.prisma.slaPolicy.findFirst({
      where: { organizationId, enabled: true },
      orderBy: { updatedAt: 'desc' },
    });
    if (!policy) return null;
    const settings = await this.getSettings(organizationId);
    const start = new Date();
    const firstResponseDueAt = addBusinessMinutes(
      start,
      policy.firstResponseMinutes,
      settings.timezone,
      settings.weeklySchedule as WeeklySchedule,
    );
    const resolutionDueAt = addBusinessMinutes(
      start,
      policy.resolutionMinutes,
      settings.timezone,
      settings.weeklySchedule as WeeklySchedule,
    );
    return this.prisma.ticketSla.upsert({
      where: { organizationId_ticketId: { organizationId, ticketId } },
      create: {
        organizationId,
        ticketId,
        policyId: policy.id,
        firstResponseDueAt,
        resolutionDueAt,
      },
      update: {},
    });
  }

  async assignNext(organizationId: string, ticketId: string) {
    const ticket = await this.prisma.ticket.findFirst({
      where: { organizationId, id: ticketId },
      select: {
        id: true,
        category: true,
        language: true,
        priority: true,
        conversation: { select: { source: true } },
        assignee: { select: { userId: true } },
      },
    });
    if (!ticket) throw new NotFoundException('Ticket not found.');
    if (ticket.assignee)
      return { assignedUserId: ticket.assignee.userId, fallback: false, strategy: 'EXISTING' };
    const settings = await this.prisma.organizationSlaSettings.findUnique({
      where: { organizationId },
      select: { routingStrategy: true, routingPolicy: true, timezone: true, weeklySchedule: true },
    });
    const policy = (settings?.routingPolicy ?? {}) as {
      teamId?: string;
      channels?: string[];
      priorities?: string[];
      businessHoursOnly?: boolean;
    };
    if (
      !routingPolicyAllowsTicket(
        { channel: ticket.conversation?.source ?? 'STAFF', priority: ticket.priority },
        policy,
        !settings ||
          isBusinessOpen(new Date(), settings.timezone, settings.weeklySchedule as WeeklySchedule),
      )
    ) {
      await this.prisma.assignmentHistory.create({
        data: { organizationId, ticketId, reason: 'ROUTING_POLICY_FALLBACK' },
      });
      return { assignedUserId: null, fallback: true, strategy: 'ROUTING_POLICY' };
    }
    const agents = await this.prisma.membership.findMany({
      where: {
        organizationId,
        role: { in: ['AGENT', 'SUPERVISOR'] },
        user: { status: 'ACTIVE' },
        ...(policy.teamId
          ? { teamMemberships: { some: { teamId: policy.teamId, organizationId } } }
          : {}),
      },
      orderBy: { userId: 'asc' },
      select: {
        userId: true,
        routingProfile: { select: { capacity: true, skills: true, languages: true, active: true } },
      },
    });
    if (!agents.length) {
      await this.prisma.assignmentHistory.create({
        data: { organizationId, ticketId, reason: 'NO_ELIGIBLE_AGENT' },
      });
      return { assignedUserId: null, fallback: true, strategy: 'FALLBACK' };
    }
    const counts = await this.prisma.ticketAssignment.groupBy({
      by: ['userId'],
      where: { organizationId, ticket: { status: { in: ['OPEN', 'PENDING'] } } },
      _count: { userId: true },
    });
    const active = new Map(counts.map((row) => [row.userId, row._count.userId]));
    const strategy: RoutingStrategy =
      settings?.routingStrategy === 'ROUND_ROBIN' ? 'ROUND_ROBIN' : 'LEAST_ACTIVE';
    const previous =
      strategy === 'ROUND_ROBIN'
        ? await this.prisma.assignmentHistory.findFirst({
            where: { organizationId, userId: { not: null } },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            select: { userId: true },
          })
        : null;
    const assignee = chooseRoute(
      ticket,
      agents.map((agent) => ({
        userId: agent.userId,
        capacity: agent.routingProfile?.capacity ?? 20,
        activeCount: active.get(agent.userId) ?? 0,
        skills: agent.routingProfile?.skills ?? [],
        languages: agent.routingProfile?.languages ?? [],
        active: agent.routingProfile?.active ?? true,
      })),
      strategy,
      previous?.userId,
    );
    if (!assignee) {
      await this.prisma.assignmentHistory.create({
        data: { organizationId, ticketId, reason: 'CAPACITY_SKILL_LANGUAGE_FALLBACK' },
      });
      return { assignedUserId: null, fallback: true, strategy: 'FALLBACK' };
    }
    let historyId = '';
    await this.prisma.$transaction(
      async (tx) => {
        await tx.ticketAssignment.upsert({
          where: { organizationId_ticketId: { organizationId, ticketId } },
          create: { organizationId, ticketId, userId: assignee.userId },
          update: { userId: assignee.userId, assignedAt: new Date() },
        });
        const history = await tx.assignmentHistory.create({
          data: {
            organizationId,
            ticketId,
            userId: assignee.userId,
            reason: strategy === 'ROUND_ROBIN' ? 'ROUND_ROBIN' : 'LEAST_ACTIVE_DETERMINISTIC',
          },
        });
        historyId = history.id;
        await tx.ticketEvent.create({
          data: {
            organizationId,
            ticketId,
            type: 'ASSIGNED',
            summary:
              strategy === 'ROUND_ROBIN'
                ? 'Ticket assigned using round-robin routing among eligible Agents and Supervisors.'
                : 'Ticket assigned using deterministic least-active routing.',
          },
        });
        await tx.auditEvent.create({
          data: {
            organizationId,
            action: 'ticket.assignment.routed',
            targetType: 'ticket',
            targetId: ticketId,
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    if (historyId)
      await this.teams.notify({
        organizationId,
        userId: assignee.userId,
        kind: 'TICKET_ASSIGNED',
        title: 'Ticket assigned',
        body: 'A ticket was assigned using the organization routing policy.',
        resourceId: ticketId,
        dedupeKey: `routing:${historyId}`,
      });
    return { assignedUserId: assignee.userId, fallback: false, strategy };
  }

  async routingProfiles(organizationId: string) {
    const members = await this.prisma.membership.findMany({
      where: { organizationId, role: { in: ['AGENT', 'SUPERVISOR'] }, user: { status: 'ACTIVE' } },
      orderBy: { userId: 'asc' },
      select: {
        userId: true,
        role: true,
        user: { select: { name: true, email: true } },
        routingProfile: true,
      },
    });
    return members.map((member) => ({
      userId: member.userId,
      role: member.role,
      name: member.user.name,
      email: member.user.email,
      profile: member.routingProfile ?? { capacity: 20, skills: [], languages: [], active: true },
    }));
  }

  async saveRoutingProfile(
    organizationId: string,
    userId: string,
    input: { capacity: number; skills: string[]; languages: string[]; active: boolean },
  ) {
    if (
      !Number.isInteger(input.capacity) ||
      input.capacity < 1 ||
      input.capacity > 1000 ||
      input.skills.some(
        (skill) => !['BILLING', 'TECHNICAL', 'ACCOUNT', 'FEATURE_REQUEST', 'OTHER'].includes(skill),
      ) ||
      input.languages.some((language) => !/^[a-z]{2,3}(?:-[A-Z]{2})?$/.test(language))
    )
      throw new BadRequestException(
        'Routing profile capacity, skills, or language codes are invalid.',
      );
    const member = await this.prisma.membership.findFirst({
      where: {
        organizationId,
        userId,
        role: { in: ['AGENT', 'SUPERVISOR'] },
        user: { status: 'ACTIVE' },
      },
      select: { id: true },
    });
    if (!member)
      throw new NotFoundException('Active Agent or Supervisor not found in this organization.');
    return this.prisma.agentRoutingProfile.upsert({
      where: { organizationId_userId: { organizationId, userId } },
      create: { organizationId, userId, ...input },
      update: input,
    });
  }

  async recordPublicReply(organizationId: string, ticketId: string, at = new Date()) {
    await this.prisma.ticketSla.updateMany({
      where: { organizationId, ticketId, firstRespondedAt: null },
      data: { firstRespondedAt: at },
    });
  }

  async recordResolution(
    organizationId: string,
    ticketId: string,
    resolved: boolean,
    at = new Date(),
  ) {
    await this.prisma.ticketSla.updateMany({
      where: { organizationId, ticketId },
      data: { resolvedAt: resolved ? at : null, status: resolved ? 'COMPLETE' : 'ON_TRACK' },
    });
  }

  async list(organizationId: string) {
    return this.prisma.ticketSla.findMany({
      where: { organizationId },
      orderBy: [{ resolutionDueAt: 'asc' }, { ticketId: 'asc' }],
      take: 200,
      include: {
        ticket: { select: { id: true, title: true, status: true, priority: true } },
        policy: { select: { name: true } },
      },
    });
  }

  async scan(now = new Date()) {
    const policies = await this.prisma.slaPolicy.findMany({
      where: { enabled: true },
      select: { id: true, warningMinutes: true },
    });
    for (const policy of policies) {
      const warningAt = new Date(now.getTime() + policy.warningMinutes * 60_000);
      const due = await this.prisma.ticketSla.findMany({
        where: {
          policyId: policy.id,
          status: { in: ['ON_TRACK', 'WARNING', 'BREACHED'] },
          resolvedAt: null,
          OR: [
            { resolutionDueAt: { lte: warningAt } },
            { firstResponseDueAt: { lte: warningAt }, firstRespondedAt: null },
          ],
        },
        orderBy: { resolutionDueAt: 'asc' },
        take: 500,
      });
      for (const sla of due) {
        if (sla.status === 'BREACHED' && !sla.escalatedAt) {
          await this.escalate(sla.organizationId, sla.ticketId);
          await this.prisma.ticketSla.updateMany({
            where: {
              organizationId: sla.organizationId,
              ticketId: sla.ticketId,
              status: 'BREACHED',
              escalatedAt: null,
            },
            data: { escalatedAt: now },
          });
          continue;
        }
        const breach =
          sla.resolutionDueAt <= now || (!sla.firstRespondedAt && sla.firstResponseDueAt <= now);
        const warning =
          !breach &&
          (sla.resolutionDueAt <= warningAt ||
            (!sla.firstRespondedAt && sla.firstResponseDueAt <= warningAt));
        const next = breach ? 'BREACHED' : warning ? 'WARNING' : sla.status;
        if (next === sla.status) continue;
        const changed = await this.prisma.ticketSla.updateMany({
          where: { organizationId: sla.organizationId, ticketId: sla.ticketId, status: sla.status },
          data: { status: next, warningAt: warning ? now : sla.warningAt },
        });
        if (!changed.count) continue;
        try {
          await this.prisma.ticketEvent.create({
            data: {
              organizationId: sla.organizationId,
              ticketId: sla.ticketId,
              type: 'UPDATED',
              summary: breach ? 'SLA target breached.' : 'SLA warning: target is approaching.',
            },
          });
        } catch (error) {
          this.logger.warn(
            `SLA event record failed for ${sla.ticketId}: ${error instanceof Error ? error.name : 'unknown'}`,
          );
        }
        if (breach) {
          await this.escalate(sla.organizationId, sla.ticketId);
          await this.prisma.ticketSla.updateMany({
            where: {
              organizationId: sla.organizationId,
              ticketId: sla.ticketId,
              status: 'BREACHED',
              escalatedAt: null,
            },
            data: { escalatedAt: now },
          });
        }
      }
    }
  }

  private async escalate(organizationId: string, ticketId: string) {
    const supervisors = await this.prisma.membership.findMany({
      where: { organizationId, role: 'SUPERVISOR', user: { status: 'ACTIVE' } },
      orderBy: { userId: 'asc' },
      select: { userId: true },
    });
    if (!supervisors.length) {
      await this.prisma.assignmentHistory.create({
        data: { organizationId, ticketId, reason: 'SLA_BREACH_NO_SUPERVISOR' },
      });
      return;
    }
    const counts = await this.prisma.ticketAssignment.groupBy({
      by: ['userId'],
      where: { organizationId, ticket: { status: { in: ['OPEN', 'PENDING'] } } },
      _count: { userId: true },
    });
    const active = new Map(counts.map((row) => [row.userId, row._count.userId]));
    supervisors.sort(
      (a, b) =>
        (active.get(a.userId) ?? 0) - (active.get(b.userId) ?? 0) ||
        a.userId.localeCompare(b.userId),
    );
    const supervisor = supervisors[0];
    await this.prisma.$transaction(
      async (tx) => {
        await tx.ticketAssignment.upsert({
          where: { organizationId_ticketId: { organizationId, ticketId } },
          create: { organizationId, ticketId, userId: supervisor.userId },
          update: { userId: supervisor.userId, assignedAt: new Date() },
        });
        await tx.assignmentHistory.create({
          data: {
            organizationId,
            ticketId,
            userId: supervisor.userId,
            reason: 'SLA_BREACH_ESCALATION',
          },
        });
        await tx.ticketEvent.create({
          data: {
            organizationId,
            ticketId,
            type: 'ASSIGNED',
            summary: 'Overdue ticket escalated to a supervisor.',
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    await this.teams.notify({
      organizationId,
      userId: supervisor.userId,
      kind: 'SLA_BREACH',
      title: 'SLA breach escalation',
      body: 'An overdue support ticket was escalated to you.',
      resourceId: ticketId,
      dedupeKey: `sla-breach:${ticketId}`,
    });
  }

  private async recalculate(
    organizationId: string,
    ticketId: string,
    policy: { id: string; firstResponseMinutes: number; resolutionMinutes: number },
    settings: { timezone: string; weeklySchedule: Prisma.JsonValue },
  ) {
    const start = new Date();
    const schedule = settings.weeklySchedule as WeeklySchedule;
    await this.prisma.ticketSla.updateMany({
      where: { organizationId, ticketId },
      data: {
        policyId: policy.id,
        firstResponseDueAt: addBusinessMinutes(
          start,
          policy.firstResponseMinutes,
          settings.timezone,
          schedule,
        ),
        resolutionDueAt: addBusinessMinutes(
          start,
          policy.resolutionMinutes,
          settings.timezone,
          schedule,
        ),
        status: 'ON_TRACK',
      },
    });
  }
}
