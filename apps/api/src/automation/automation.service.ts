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
import { Queue, Worker } from 'bullmq';

type Trigger = 'TICKET_CREATED' | 'TICKET_PRIORITY_CHANGED';
type Condition = {
  field: 'priority' | 'status' | 'category' | 'unassigned';
  op: 'equals' | 'not_equals';
  value: string | boolean;
};
type Action = { type: 'SET_PRIORITY' | 'ADD_TAG' | 'ASSIGN_USER'; value: string };
type RuleInput = {
  name: string;
  enabled?: boolean;
  trigger: Trigger;
  conditions: Condition[];
  actions: Action[];
};

@Injectable()
export class AutomationService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AutomationService.name);
  private queue?: Queue;
  private worker?: Worker;
  private recoveryTimer?: NodeJS.Timeout;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    if (process.env.REDIS_URL) {
      const url = new URL(process.env.REDIS_URL);
      const connection = {
        host: url.hostname,
        port: Number(url.port || 6379),
        username: url.username || undefined,
        password: url.password || undefined,
        tls: url.protocol === 'rediss:' ? {} : undefined,
      };
      this.queue = new Queue('automation-execution', { connection });
      this.worker = new Worker(
        'automation-execution',
        async (job) => this.execute(job.data.organizationId, job.data.executionId),
        { connection, concurrency: 2 },
      );
      this.worker.on('failed', (job, error) =>
        this.logger.error(`Automation job ${job?.id ?? 'unknown'} failed: ${error.message}`),
      );
    }
    this.recoveryTimer = setInterval(() => {
      void this.dispatchQueued().catch((error: unknown) => {
        this.logger.error(
          `Automation recovery scan failed: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
      });
    }, 5000);
    this.recoveryTimer.unref();
  }

  async onModuleDestroy() {
    if (this.recoveryTimer) clearInterval(this.recoveryTimer);
    await this.worker?.close();
    await this.queue?.close();
  }

  async list(organizationId: string) {
    return this.prisma.automationRule.findMany({
      where: { organizationId },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      take: 100,
    });
  }

  async create(organizationId: string, input: RuleInput) {
    this.validate(input);
    await this.validateReferences(organizationId, input.actions);
    return this.prisma.$transaction(async (tx) => {
      const rule = await tx.automationRule.create({
        data: {
          organizationId,
          name: input.name.trim(),
          enabled: input.enabled ?? false,
          trigger: input.trigger,
          conditions: input.conditions as Prisma.InputJsonValue,
          actions: input.actions as Prisma.InputJsonValue,
        },
      });
      await tx.automationRuleVersion.create({
        data: { organizationId, ruleId: rule.id, version: 1, snapshot: this.snapshot(rule) },
      });
      return rule;
    });
  }

  async update(organizationId: string, ruleId: string, input: Partial<RuleInput>) {
    const current = await this.prisma.automationRule.findFirst({
      where: { organizationId, id: ruleId },
    });
    if (!current) throw new NotFoundException('Automation rule not found.');
    const next = {
      name: input.name ?? current.name,
      enabled: input.enabled ?? current.enabled,
      trigger: input.trigger ?? current.trigger,
      conditions: input.conditions ?? current.conditions,
      actions: input.actions ?? current.actions,
    };
    this.validate(next as RuleInput);
    await this.validateReferences(organizationId, next.actions as unknown as Action[]);
    return this.prisma.$transaction(async (tx) => {
      const rule = await tx.automationRule.update({
        where: { id: ruleId },
        data: {
          ...next,
          name: next.name.trim(),
          version: { increment: 1 },
          conditions: next.conditions as Prisma.InputJsonValue,
          actions: next.actions as Prisma.InputJsonValue,
        },
      });
      await tx.automationRuleVersion.create({
        data: { organizationId, ruleId, version: rule.version, snapshot: this.snapshot(rule) },
      });
      return rule;
    });
  }

  async executions(organizationId: string, ruleId: string) {
    const rule = await this.prisma.automationRule.findFirst({
      where: { id: ruleId, organizationId },
      select: { id: true },
    });
    if (!rule) throw new NotFoundException('Automation rule not found.');
    return this.prisma.automationExecution.findMany({
      where: { organizationId, ruleId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async versions(organizationId: string, ruleId: string) {
    const rule = await this.prisma.automationRule.findFirst({
      where: { organizationId, id: ruleId },
      select: { id: true },
    });
    if (!rule) throw new NotFoundException('Automation rule not found.');
    return this.prisma.automationRuleVersion.findMany({
      where: { organizationId, ruleId },
      orderBy: { version: 'desc' },
      take: 100,
    });
  }

  async retry(organizationId: string, executionId: string) {
    const execution = await this.prisma.automationExecution.findFirst({
      where: { organizationId, id: executionId },
      select: { id: true, status: true },
    });
    if (!execution) throw new NotFoundException('Automation execution not found.');
    if (execution.status !== 'FAILED')
      throw new BadRequestException('Only failed executions can be retried.');
    await this.prisma.automationExecution.update({
      where: { id: executionId },
      data: { status: 'QUEUED', failureReason: null, completedAt: null },
    });
    try {
      await this.dispatchQueued();
    } catch (error) {
      this.logger.warn(
        `Automation retry remains queued: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
    return { id: executionId, status: 'QUEUED' };
  }

  async dryRun(organizationId: string, ruleId: string, ticketId: string) {
    const rule = await this.prisma.automationRule.findFirst({
      where: { id: ruleId, organizationId },
    });
    const ticket = await this.prisma.ticket.findFirst({
      where: { id: ticketId, organizationId },
      include: { assignee: true, tags: true },
    });
    if (!rule || !ticket) throw new NotFoundException('Rule or ticket not found.');
    const conditions = rule.conditions as unknown as Condition[];
    const actions = rule.actions as unknown as Action[];
    return { matched: this.matches(conditions, ticket), actions, ticketId, applied: false };
  }

  async enqueueTicketEvent(
    organizationId: string,
    ticketId: string,
    trigger: Trigger,
    eventKey: string,
  ) {
    const rules = await this.prisma.automationRule.findMany({
      where: { organizationId, trigger, enabled: true },
      select: { id: true },
    });
    for (const rule of rules) {
      const execution = await this.prisma.automationExecution.upsert({
        where: { organizationId_ruleId_eventKey: { organizationId, ruleId: rule.id, eventKey } },
        create: {
          organizationId,
          ruleId: rule.id,
          eventKey,
          eventType: trigger,
          resourceId: ticketId,
        },
        update: {},
        select: { id: true, status: true },
      });
      if (execution.status === 'QUEUED') {
        try {
          await this.dispatchQueued();
        } catch (error) {
          this.logger.warn(
            `Automation execution remains queued: ${error instanceof Error ? error.name : 'unknown'}`,
          );
        }
      }
    }
  }

  private async dispatchQueued() {
    if (!this.queue) return;
    const pending = await this.prisma.automationExecution.findMany({
      where: { status: 'QUEUED' },
      orderBy: { createdAt: 'asc' },
      take: 100,
      select: { id: true, organizationId: true },
    });
    for (const execution of pending) {
      const prior = await this.queue.getJob(execution.id);
      if (prior && (await prior.getState()) === 'failed') await prior.remove();
      await this.queue.add(
        'execute',
        { organizationId: execution.organizationId, executionId: execution.id },
        {
          jobId: execution.id,
          attempts: 4,
          backoff: { type: 'exponential', delay: 1000 },
          removeOnComplete: 1000,
          removeOnFail: 5000,
        },
      );
    }
  }

  private async execute(organizationId: string, executionId: string) {
    const execution = await this.prisma.automationExecution.findFirst({
      where: { id: executionId, organizationId },
      include: { rule: true },
    });
    if (!execution || execution.status === 'SUCCEEDED') return;
    const changed = await this.prisma.automationExecution.updateMany({
      where: { id: executionId, organizationId, status: { in: ['QUEUED', 'FAILED'] } },
      data: { status: 'RUNNING', attempt: { increment: 1 } },
    });
    if (!changed.count) return;
    try {
      const ticket = await this.prisma.ticket.findFirst({
        where: { id: execution.resourceId, organizationId },
        include: { assignee: true, tags: true },
      });
      if (!ticket) throw new Error('Ticket no longer exists.');
      const conditions = execution.rule.conditions as unknown as Condition[];
      if (this.matches(conditions, ticket)) {
        const actions = execution.rule.actions as unknown as Action[];
        await this.prisma.$transaction(async (tx) => {
          for (const action of actions) {
            if (action.type === 'SET_PRIORITY')
              await tx.ticket.updateMany({
                where: { organizationId, id: ticket.id },
                data: { priority: action.value as never },
              });
            if (action.type === 'ADD_TAG')
              await tx.ticketTag.upsert({
                where: {
                  organizationId_ticketId_tagId: {
                    organizationId,
                    ticketId: ticket.id,
                    tagId: action.value,
                  },
                },
                create: { organizationId, ticketId: ticket.id, tagId: action.value },
                update: {},
              });
            if (action.type === 'ASSIGN_USER')
              await tx.ticketAssignment.upsert({
                where: { organizationId_ticketId: { organizationId, ticketId: ticket.id } },
                create: { organizationId, ticketId: ticket.id, userId: action.value },
                update: { userId: action.value, assignedAt: new Date() },
              });
          }
        });
      }
      await this.prisma.automationExecution.update({
        where: { id: executionId },
        data: { status: 'SUCCEEDED', completedAt: new Date(), failureReason: null },
      });
    } catch (error) {
      await this.prisma.automationExecution.update({
        where: { id: executionId },
        data: { status: 'FAILED', failureReason: 'Automation action failed.' },
      });
      throw error;
    }
  }

  private matches(
    conditions: Condition[],
    ticket: { priority: string; status: string; category: string; assignee: unknown },
  ) {
    return conditions.every((condition) => {
      const actual = condition.field === 'unassigned' ? !ticket.assignee : ticket[condition.field];
      return condition.op === 'equals' ? actual === condition.value : actual !== condition.value;
    });
  }

  private validate(input: RuleInput) {
    if (
      !input.name?.trim() ||
      input.name.length > 120 ||
      !['TICKET_CREATED', 'TICKET_PRIORITY_CHANGED'].includes(input.trigger)
    )
      throw new BadRequestException('Invalid automation rule name or trigger.');
    if (
      !Array.isArray(input.conditions) ||
      input.conditions.length > 5 ||
      !Array.isArray(input.actions) ||
      !input.actions.length ||
      input.actions.length > 10
    )
      throw new BadRequestException(
        'Automation rules require at most five conditions and one to ten actions.',
      );
    if (
      input.conditions.some(
        (item) =>
          !item ||
          !['priority', 'status', 'category', 'unassigned'].includes(item.field) ||
          !['equals', 'not_equals'].includes(item.op) ||
          (item.field === 'unassigned'
            ? typeof item.value !== 'boolean'
            : typeof item.value !== 'string' || !item.value || item.value.length > 80) ||
          (item.field === 'priority' &&
            !['LOW', 'NORMAL', 'HIGH', 'URGENT'].includes(String(item.value))) ||
          (item.field === 'status' &&
            !['OPEN', 'PENDING', 'RESOLVED'].includes(String(item.value))),
      )
    )
      throw new BadRequestException('Unsupported automation condition.');
    if (
      input.actions.some(
        (item) =>
          !item ||
          !['SET_PRIORITY', 'ADD_TAG', 'ASSIGN_USER'].includes(item.type) ||
          typeof item.value !== 'string' ||
          !item.value ||
          (item.type !== 'SET_PRIORITY' &&
            !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
              item.value,
            )) ||
          (item.type === 'SET_PRIORITY' &&
            !['LOW', 'NORMAL', 'HIGH', 'URGENT'].includes(item.value)),
      )
    )
      throw new BadRequestException('Unsupported automation action.');
  }

  private async validateReferences(organizationId: string, actions: Action[]) {
    for (const action of actions) {
      if (action.type === 'ADD_TAG') {
        const tag = await this.prisma.supportTag.findFirst({
          where: { id: action.value, organizationId },
          select: { id: true },
        });
        if (!tag) throw new BadRequestException('Automation tag must belong to this organization.');
      }
      if (action.type === 'ASSIGN_USER') {
        const member = await this.prisma.membership.findFirst({
          where: {
            organizationId,
            userId: action.value,
            role: { in: ['AGENT', 'SUPERVISOR'] },
            user: { status: 'ACTIVE' },
          },
          select: { id: true },
        });
        if (!member)
          throw new BadRequestException(
            'Automation assignee must be an active Agent or Supervisor in this organization.',
          );
      }
    }
  }

  private snapshot(rule: {
    name: string;
    enabled: boolean;
    trigger: string;
    conditions: Prisma.JsonValue;
    actions: Prisma.JsonValue;
  }): Prisma.InputJsonValue {
    return {
      name: rule.name,
      enabled: rule.enabled,
      trigger: rule.trigger,
      conditions: rule.conditions as Prisma.InputJsonValue,
      actions: rule.actions as Prisma.InputJsonValue,
    };
  }
}
