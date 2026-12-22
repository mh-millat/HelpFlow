import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/database/prisma.service';
import { AutomationService } from '../src/automation/automation.service';

const enabled = process.env.HF_RUN_DATABASE_INTEGRATION === '1';

describe.runIf(enabled)('automation worker database and Redis integration', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let organizationId: string | undefined;

  beforeAll(async () => {
    const [{ NestFactory }, { AppModule }] = await Promise.all([
      import('@nestjs/core'),
      import('../src/app.module'),
    ]);
    app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    if (organizationId) {
      await prisma.organization.deleteMany({ where: { id: organizationId } });
    }
    if (app) await app.close();
  });

  it('dispatches a persisted ticket event through BullMQ and applies its database action', async () => {
    const suffix = randomUUID();
    const organization = await prisma.organization.create({
      data: { name: `Worker integration ${suffix}`, slug: `worker-${suffix}` },
    });
    organizationId = organization.id;
    const customer = await prisma.customer.create({
      data: { organizationId, name: 'Worker integration customer' },
    });
    const ticket = await prisma.ticket.create({
      data: {
        organizationId,
        customerId: customer.id,
        title: 'Worker integration ticket',
        description: 'Temporary local integration fixture.',
      },
    });
    const automation = app.get(AutomationService);
    const rule = await automation.create(organizationId, {
      name: `Set worker ticket priority ${suffix}`,
      enabled: true,
      trigger: 'TICKET_CREATED',
      conditions: [],
      actions: [{ type: 'SET_PRIORITY', value: 'HIGH' }],
    });

    await automation.enqueueTicketEvent(
      organizationId,
      ticket.id,
      'TICKET_CREATED',
      `worker-integration-${suffix}`,
    );

    let execution: Awaited<ReturnType<typeof prisma.automationExecution.findFirst>> = null;
    const deadline = Date.now() + 10_000;
    while (Date.now() < deadline) {
      execution = await prisma.automationExecution.findFirst({
        where: { organizationId, ruleId: rule.id, resourceId: ticket.id },
      });
      if (execution?.status === 'SUCCEEDED') break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    expect(execution?.status).toBe('SUCCEEDED');
    await expect(
      prisma.ticket.findFirstOrThrow({ where: { organizationId, id: ticket.id } }),
    ).resolves.toMatchObject({ priority: 'HIGH' });
  }, 15_000);
});
