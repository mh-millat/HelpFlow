import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AutomationService } from '../src/automation/automation.service';

describe('AutomationService', () => {
  it('scopes dry runs to the requested organization and never applies actions', async () => {
    const rule = {
      id: 'rule',
      organizationId: 'org-a',
      conditions: [],
      actions: [{ type: 'SET_PRIORITY', value: 'HIGH' }],
    };
    const ruleFind = vi.fn().mockResolvedValue(rule);
    const ticketFind = vi.fn().mockResolvedValue({
      id: 'ticket',
      organizationId: 'org-a',
      priority: 'NORMAL',
      status: 'OPEN',
      category: 'GENERAL',
      assignee: null,
      tags: [],
    });
    const service = new AutomationService({
      automationRule: { findFirst: ruleFind },
      ticket: { findFirst: ticketFind },
    } as never);
    await expect(service.dryRun('org-a', 'rule', 'ticket')).resolves.toEqual({
      matched: true,
      actions: rule.actions,
      ticketId: 'ticket',
      applied: false,
    });
    expect(ruleFind).toHaveBeenCalledWith({ where: { id: 'rule', organizationId: 'org-a' } });
    expect(ticketFind).toHaveBeenCalledWith({
      where: { id: 'ticket', organizationId: 'org-a' },
      include: { assignee: true, tags: true },
    });
  });

  it('does not return rules or tickets across organization boundaries', async () => {
    const service = new AutomationService({
      automationRule: { findFirst: vi.fn().mockResolvedValue(null) },
      ticket: { findFirst: vi.fn().mockResolvedValue({ id: 'ticket' }) },
    } as never);
    await expect(service.dryRun('org-b', 'foreign-rule', 'ticket')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('re-dispatches durable queued executions using stable job identifiers', async () => {
    const findMany = vi.fn().mockResolvedValue([{ id: 'execution', organizationId: 'org-a' }]);
    const add = vi.fn().mockResolvedValue(undefined);
    const getJob = vi.fn().mockResolvedValue(null);
    const service = new AutomationService({ automationExecution: { findMany } } as never);
    service['queue'] = { add, getJob } as never;
    await (service as unknown as { dispatchQueued: () => Promise<void> }).dispatchQueued();
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: 'QUEUED' }, take: 100 }),
    );
    expect(add).toHaveBeenCalledWith(
      'execute',
      { organizationId: 'org-a', executionId: 'execution' },
      expect.objectContaining({ jobId: 'execution' }),
    );
  });

  it('allows retries only for failed executions scoped to the organization', async () => {
    const findFirst = vi.fn().mockResolvedValue({ id: 'execution', status: 'FAILED' });
    const update = vi.fn().mockResolvedValue(undefined);
    const findMany = vi.fn().mockResolvedValue([]);
    const service = new AutomationService({
      automationExecution: { findFirst, update, findMany },
    } as never);
    await expect(service.retry('org-a', 'execution')).resolves.toEqual({
      id: 'execution',
      status: 'QUEUED',
    });
    expect(findFirst).toHaveBeenCalledWith({
      where: { organizationId: 'org-a', id: 'execution' },
      select: { id: true, status: true },
    });
    expect(update).toHaveBeenCalledWith({
      where: { id: 'execution' },
      data: { status: 'QUEUED', failureReason: null, completedAt: null },
    });
  });

  it('runs matching actions in one transaction and records success', async () => {
    const executionUpdate = vi.fn().mockResolvedValue(undefined);
    const ticketUpdate = vi.fn().mockResolvedValue({ count: 1 });
    const transaction = vi.fn(async (work: (tx: unknown) => Promise<void>) =>
      work({ ticket: { updateMany: ticketUpdate } }),
    );
    const service = new AutomationService({
      automationExecution: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'execution',
          resourceId: 'ticket',
          status: 'QUEUED',
          rule: { conditions: [], actions: [{ type: 'SET_PRIORITY', value: 'HIGH' }] },
        }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        update: executionUpdate,
      },
      ticket: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'ticket',
          priority: 'NORMAL',
          status: 'OPEN',
          category: 'OTHER',
          assignee: null,
        }),
      },
      $transaction: transaction,
    } as never);
    await (
      service as unknown as { execute: (org: string, execution: string) => Promise<void> }
    ).execute('org-a', 'execution');
    expect(ticketUpdate).toHaveBeenCalledWith({
      where: { organizationId: 'org-a', id: 'ticket' },
      data: { priority: 'HIGH' },
    });
    expect(transaction).toHaveBeenCalledOnce();
    expect(executionUpdate).toHaveBeenCalledWith({
      where: { id: 'execution' },
      data: { status: 'SUCCEEDED', completedAt: expect.any(Date), failureReason: null },
    });
  });

  it('records a sanitized failure and rethrows action errors for queue retries', async () => {
    const executionUpdate = vi.fn().mockResolvedValue(undefined);
    const actionError = new Error('sensitive details must not be stored');
    const transaction = vi.fn(async (work: (tx: unknown) => Promise<void>) =>
      work({ ticket: { updateMany: vi.fn().mockRejectedValue(actionError) } }),
    );
    const service = new AutomationService({
      automationExecution: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'execution',
          resourceId: 'ticket',
          status: 'QUEUED',
          rule: { conditions: [], actions: [{ type: 'SET_PRIORITY', value: 'HIGH' }] },
        }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        update: executionUpdate,
      },
      ticket: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'ticket',
          priority: 'NORMAL',
          status: 'OPEN',
          category: 'OTHER',
          assignee: null,
        }),
      },
      $transaction: transaction,
    } as never);
    await expect(
      (
        service as unknown as { execute: (org: string, execution: string) => Promise<void> }
      ).execute('org-a', 'execution'),
    ).rejects.toBe(actionError);
    expect(executionUpdate).toHaveBeenCalledWith({
      where: { id: 'execution' },
      data: { status: 'FAILED', failureReason: 'Automation action failed.' },
    });
  });
});
