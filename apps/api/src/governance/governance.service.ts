import { BadRequestException, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

@Injectable()
export class GovernanceService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.sweepRetention().catch(() => undefined), 60 * 60_000);
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async retention(organizationId: string) {
    const policy = await this.prisma.organizationRetentionPolicy.findUnique({
      where: { organizationId },
      select: {
        aiSessionDays: true,
        resolvedTicketDays: true,
        auditEventDays: true,
        updatedAt: true,
      },
    });
    return (
      policy ?? {
        aiSessionDays: null,
        resolvedTicketDays: null,
        auditEventDays: null,
        updatedAt: null,
      }
    );
  }
  async updateRetention(
    organizationId: string,
    actorUserId: string,
    input: {
      aiSessionDays?: number | null;
      resolvedTicketDays?: number | null;
      auditEventDays?: number | null;
    },
  ) {
    const data = Object.fromEntries(
      Object.entries(input).filter(([, value]) => value !== undefined),
    );
    if (!Object.keys(data).length)
      throw new BadRequestException('Provide at least one retention setting.');
    return this.prisma.$transaction(async (tx) => {
      const policy = await tx.organizationRetentionPolicy.upsert({
        where: { organizationId },
        create: { organizationId, ...data },
        update: data,
        select: {
          aiSessionDays: true,
          resolvedTicketDays: true,
          auditEventDays: true,
          updatedAt: true,
        },
      });
      await tx.auditEvent.create({
        data: {
          organizationId,
          actorUserId,
          action: 'retention.policy_updated',
          targetType: 'organization_retention_policy',
          targetId: organizationId,
        },
      });
      return policy;
    });
  }
  async sweepRetention() {
    const policies = await this.prisma.organizationRetentionPolicy.findMany({
      where: {
        OR: [
          { aiSessionDays: { not: null } },
          { resolvedTicketDays: { not: null } },
          { auditEventDays: { not: null } },
        ],
      },
      select: {
        organizationId: true,
        aiSessionDays: true,
        resolvedTicketDays: true,
        auditEventDays: true,
      },
    });
    const now = Date.now();
    for (const policy of policies) {
      if (policy.aiSessionDays)
        await this.prisma.aiSession.deleteMany({
          where: {
            organizationId: policy.organizationId,
            createdAt: { lt: new Date(now - policy.aiSessionDays * 86_400_000) },
          },
        });
      if (policy.resolvedTicketDays)
        await this.prisma.ticket.deleteMany({
          where: {
            organizationId: policy.organizationId,
            status: 'RESOLVED',
            updatedAt: { lt: new Date(now - policy.resolvedTicketDays * 86_400_000) },
          },
        });
      if (policy.auditEventDays)
        await this.prisma.auditEvent.deleteMany({
          where: {
            organizationId: policy.organizationId,
            createdAt: { lt: new Date(now - policy.auditEventDays * 86_400_000) },
          },
        });
    }
  }

  private where(organizationId: string, query: { from?: string; to?: string; q?: string }) {
    const from = query.from ? new Date(query.from) : undefined;
    const to = query.to ? new Date(query.to) : undefined;
    if (
      (from && !Number.isFinite(from.getTime())) ||
      (to && !Number.isFinite(to.getTime())) ||
      (from && to && from >= to)
    )
      throw new BadRequestException('Choose a valid audit date range.');
    const term = query.q?.trim();
    return {
      organizationId,
      ...(from || to
        ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } }
        : {}),
      ...(term
        ? {
            OR: [
              { action: { contains: term, mode: 'insensitive' as const } },
              { targetType: { contains: term, mode: 'insensitive' as const } },
              { targetId: { contains: term, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
  }

  async search(organizationId: string, query: { from?: string; to?: string; q?: string }) {
    const where = this.where(organizationId, query);
    const events = await this.prisma.auditEvent.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 500,
      select: {
        id: true,
        actorUserId: true,
        action: true,
        targetType: true,
        targetId: true,
        createdAt: true,
      },
    });
    return { events, truncated: events.length === 500 };
  }

  async exportCsv(organizationId: string, query: { from?: string; to?: string; q?: string }) {
    const where = this.where(organizationId, query);
    const count = await this.prisma.auditEvent.count({ where });
    if (count > 10_000)
      throw new BadRequestException('Audit export is limited to 10,000 rows; add a date filter.');
    const events = await this.prisma.auditEvent.findMany({
      where,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: 10_000,
      select: {
        id: true,
        actorUserId: true,
        action: true,
        targetType: true,
        targetId: true,
        createdAt: true,
      },
    });
    const columns = ['id', 'actorUserId', 'action', 'targetType', 'targetId', 'createdAt'] as const;
    const quote = (value: unknown) => {
      let cell = String(value ?? '');
      // CSV quoting does not stop spreadsheet formula execution. Prefix dangerous
      // leading characters before quoting exported, user-controlled metadata.
      if (/^[\t\r\n ]*[=+@-]/.test(cell)) cell = `'${cell}`;
      return `"${cell.replaceAll('"', '""')}"`;
    };
    return [
      columns.join(','),
      ...events.map((event) => columns.map((column) => quote(event[column])).join(',')),
    ].join('\r\n');
  }
}
