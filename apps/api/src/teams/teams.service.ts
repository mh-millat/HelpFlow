import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { OrganizationRole } from '../generated/prisma/enums';
import { EmailSender } from '../auth/email-sender';
import { RedisService } from '../redis/redis.service';

@Injectable()
export class TeamsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TeamsService.name);
  private timer?: NodeJS.Timeout;
  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailSender,
    private readonly redis: RedisService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      void this.processEmailQueue().catch((error: unknown) =>
        this.logger.error(
          `Email notification scan failed: ${error instanceof Error ? error.name : 'unknown'}`,
        ),
      );
    }, 15_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  listTeams(organizationId: string) {
    return this.prisma.supportTeam.findMany({
      where: { organizationId },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: 100,
      include: {
        members: {
          include: {
            membership: { include: { user: { select: { id: true, name: true, email: true } } } },
          },
        },
      },
    });
  }

  setPresence(organizationId: string, userId: string, state: 'online' | 'away') {
    return this.redis
      .setPresence(organizationId, userId, state)
      .then(() => ({ state, expiresInSeconds: 90 }));
  }

  async presence(organizationId: string) {
    const members = await this.prisma.membership.findMany({
      where: {
        organizationId,
        role: { in: ['OWNER', 'ADMIN', 'SUPERVISOR', 'AGENT'] },
        user: { status: 'ACTIVE' },
      },
      orderBy: { userId: 'asc' },
      select: { userId: true, user: { select: { name: true } } },
    });
    const states = await this.redis.getPresence(
      organizationId,
      members.map((member) => member.userId),
    );
    return states.map((entry, index) => ({ ...entry, name: members[index]?.user.name ?? '' }));
  }

  async setTyping(
    organizationId: string,
    ticketId: string,
    userId: string,
    role: OrganizationRole,
    typing: boolean,
  ) {
    await this.assertTicketScope(organizationId, ticketId, userId, role);
    await this.redis.setTyping(organizationId, ticketId, userId, typing);
    return { typing, expiresInSeconds: typing ? 10 : 0 };
  }

  async typing(organizationId: string, ticketId: string, userId: string, role: OrganizationRole) {
    await this.assertTicketScope(organizationId, ticketId, userId, role);
    const members = await this.prisma.membership.findMany({
      where: {
        organizationId,
        role: { in: ['OWNER', 'ADMIN', 'SUPERVISOR', 'AGENT'] },
        user: { status: 'ACTIVE' },
      },
      select: { userId: true },
    });
    return (
      await this.redis.getTyping(
        organizationId,
        ticketId,
        members.map((member) => member.userId),
      )
    ).filter((id) => id !== userId);
  }

  async acquireLock(
    organizationId: string,
    ticketId: string,
    userId: string,
    role: OrganizationRole,
  ) {
    await this.assertTicketScope(organizationId, ticketId, userId, role);
    return this.redis.acquireTicketLock(organizationId, ticketId, userId);
  }

  async releaseLock(
    organizationId: string,
    ticketId: string,
    userId: string,
    role: OrganizationRole,
  ) {
    await this.assertTicketScope(organizationId, ticketId, userId, role);
    return { released: await this.redis.releaseTicketLock(organizationId, ticketId, userId) };
  }

  private async assertTicketScope(
    organizationId: string,
    ticketId: string,
    userId: string,
    role: OrganizationRole,
  ) {
    if (role === OrganizationRole.CUSTOMER) throw new NotFoundException('Ticket not found.');
    const ticket = await this.prisma.ticket.findFirst({
      where: {
        organizationId,
        id: ticketId,
        ...(role === OrganizationRole.AGENT || role === OrganizationRole.SUPERVISOR
          ? { assignee: { is: { userId } } }
          : {}),
      },
      select: { id: true },
    });
    if (!ticket) throw new NotFoundException('Ticket not found.');
  }

  createTeam(organizationId: string, input: { name: string; description?: string }) {
    if (!input.name.trim()) throw new BadRequestException('Team name is required.');
    return this.prisma.supportTeam.create({
      data: {
        organizationId,
        name: input.name.trim(),
        description: input.description?.trim() || null,
      },
    });
  }

  async addMember(organizationId: string, teamId: string, userId: string) {
    const team = await this.prisma.supportTeam.findFirst({
      where: { organizationId, id: teamId },
      select: { id: true },
    });
    const member = await this.prisma.membership.findFirst({
      where: {
        organizationId,
        userId,
        role: { in: ['AGENT', 'SUPERVISOR'] },
        user: { status: 'ACTIVE' },
      },
      select: { id: true },
    });
    if (!team || !member) throw new NotFoundException('Team or eligible member not found.');
    return this.prisma.teamMember.upsert({
      where: { organizationId_teamId_userId: { organizationId, teamId, userId } },
      create: { organizationId, teamId, userId },
      update: {},
    });
  }

  async removeMember(organizationId: string, teamId: string, userId: string) {
    const result = await this.prisma.teamMember.deleteMany({
      where: { organizationId, teamId, userId },
    });
    if (!result.count) throw new NotFoundException('Team membership not found.');
    return { removed: true };
  }

  async notifications(organizationId: string, userId: string) {
    return this.prisma.inAppNotification.findMany({
      where: { organizationId, userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 100,
    });
  }

  async markRead(organizationId: string, userId: string, notificationId: string) {
    const result = await this.prisma.inAppNotification.updateMany({
      where: { organizationId, userId, id: notificationId, readAt: null },
      data: { readAt: new Date() },
    });
    if (!result.count) throw new NotFoundException('Notification not found.');
    return { read: true };
  }

  async preferences(organizationId: string, userId: string) {
    return this.prisma.notificationPreference.upsert({
      where: { organizationId_userId: { organizationId, userId } },
      create: { organizationId, userId, emailEnabled: true, eventTypes: [] },
      update: {},
    });
  }

  async updatePreferences(
    organizationId: string,
    userId: string,
    input: { emailEnabled: boolean; eventTypes: string[] },
  ) {
    if (
      input.eventTypes.length > 30 ||
      input.eventTypes.some((type) => !/^[A-Z_]{2,40}$/.test(type))
    )
      throw new BadRequestException('Notification event types are invalid.');
    return this.prisma.notificationPreference.upsert({
      where: { organizationId_userId: { organizationId, userId } },
      create: { organizationId, userId, ...input },
      update: input,
    });
  }

  async notify(input: {
    organizationId: string;
    userId: string;
    kind: string;
    title: string;
    body: string;
    resourceId?: string;
    dedupeKey: string;
  }) {
    if (!/^[a-zA-Z0-9:_-]{1,200}$/.test(input.dedupeKey))
      throw new BadRequestException('Notification deduplication key is invalid.');
    const notification = await this.prisma.inAppNotification.upsert({
      where: {
        organizationId_userId_dedupeKey: {
          organizationId: input.organizationId,
          userId: input.userId,
          dedupeKey: input.dedupeKey,
        },
      },
      create: input,
      update: {},
    });
    const preference = await this.prisma.notificationPreference.findUnique({
      where: {
        organizationId_userId: { organizationId: input.organizationId, userId: input.userId },
      },
    });
    const member = await this.prisma.membership.findFirst({
      where: { organizationId: input.organizationId, userId: input.userId },
      select: { user: { select: { email: true } } },
    });
    if (
      member?.user.email &&
      preference?.emailEnabled !== false &&
      (!preference?.eventTypes.length || preference.eventTypes.includes(input.kind))
    ) {
      await this.prisma.emailDelivery.upsert({
        where: {
          organizationId_userId_dedupeKey: {
            organizationId: input.organizationId,
            userId: input.userId,
            dedupeKey: input.dedupeKey,
          },
        },
        create: {
          organizationId: input.organizationId,
          userId: input.userId,
          dedupeKey: input.dedupeKey,
          to: member.user.email,
          subject: input.title,
          text: input.body,
          html: `<p>${escapeHtml(input.body)}</p>`,
        },
        update: {},
      });
    }
    return notification;
  }

  async validateMentionTargets(organizationId: string, userIds: string[]) {
    if (!userIds.length) return;
    const members = await this.prisma.membership.findMany({
      where: {
        organizationId,
        userId: { in: userIds },
        role: { in: ['OWNER', 'ADMIN', 'SUPERVISOR', 'AGENT'] },
        user: { status: 'ACTIVE' },
      },
      select: { userId: true },
    });
    if (new Set(members.map((member) => member.userId)).size !== new Set(userIds).size)
      throw new BadRequestException('Mentions must reference active staff in this organization.');
  }

  async notifyMentions(
    organizationId: string,
    actorUserId: string,
    ticketId: string,
    replyId: string,
    userIds: string[],
  ) {
    for (const userId of new Set(userIds)) {
      if (userId === actorUserId) continue;
      await this.notify({
        organizationId,
        userId,
        kind: 'INTERNAL_MENTION',
        title: 'You were mentioned',
        body: 'A teammate mentioned you in a private ticket note.',
        resourceId: ticketId,
        dedupeKey: `mention:${replyId}:${userId}`,
      });
    }
  }

  async processEmailQueue(now = new Date()) {
    const staleAt = new Date(now.getTime() - 5 * 60_000);
    await this.prisma.emailDelivery.updateMany({
      where: { status: 'SENDING', updatedAt: { lt: staleAt } },
      data: { status: 'FAILED', failureReason: 'WORKER_INTERRUPTED', nextAttemptAt: now },
    });
    const due = await this.prisma.emailDelivery.findMany({
      where: {
        status: { in: ['PENDING', 'FAILED'] },
        attempt: { lt: 5 },
        nextAttemptAt: { lte: now },
      },
      orderBy: [{ nextAttemptAt: 'asc' }, { id: 'asc' }],
      take: 50,
    });
    for (const delivery of due) {
      const claimed = await this.prisma.emailDelivery.updateMany({
        where: { id: delivery.id, status: delivery.status, attempt: { lt: 5 } },
        data: { status: 'SENDING', attempt: { increment: 1 } },
      });
      if (!claimed.count) continue;
      try {
        await this.email.send({
          to: delivery.to,
          subject: delivery.subject,
          text: delivery.text,
          html: delivery.html,
        });
        await this.prisma.emailDelivery.update({
          where: { id: delivery.id },
          data: { status: 'SENT', sentAt: now, failureReason: null },
        });
      } catch (error) {
        await this.prisma.emailDelivery.update({
          where: { id: delivery.id },
          data: {
            status: 'FAILED',
            failureReason: error instanceof Error ? error.name.slice(0, 120) : 'DELIVERY_FAILED',
            nextAttemptAt: new Date(now.getTime() + Math.min(60, 2 ** delivery.attempt) * 60_000),
          },
        });
      }
    }
  }
}

function escapeHtml(value: string) {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] ??
      character,
  );
}
