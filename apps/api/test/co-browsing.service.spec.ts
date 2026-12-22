import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { CoBrowsingConsentStatus, OrganizationRole } from '../src/generated/prisma/enums';
import { CoBrowsingService } from '../src/tickets/co-browsing.service';

const organizationId = '1d74a416-f624-4d5b-9123-017849f913ec';
const ticketId = '31fb9aa9-0d1e-4e93-b5d8-124fced20da5';
const requestId = '237e02f8-0ea3-4f1d-96b8-94c710db562c';

describe('CoBrowsingService', () => {
  it('creates only a tenant-scoped, assigned-ticket request and keeps capture disabled', async () => {
    const ticketFindFirst = vi.fn().mockResolvedValue({
      id: ticketId,
      customerId: 'customer-1',
      customer: { accountUserId: 'customer-user' },
    });
    const create = vi.fn().mockResolvedValue({
      id: requestId,
      status: CoBrowsingConsentStatus.REQUESTED,
      requestedAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
    });
    const auditCreate = vi.fn().mockResolvedValue({});
    const prisma = {
      ticket: { findFirst: ticketFindFirst },
      $transaction: async (callback: (tx: never) => unknown) =>
        callback({
          coBrowsingConsent: { create },
          auditEvent: { create: auditCreate },
        } as never),
    };
    const service = new CoBrowsingService(prisma as never);
    await expect(
      service.request(organizationId, ticketId, 'agent-1', OrganizationRole.AGENT),
    ).resolves.toMatchObject({
      id: requestId,
      captureAvailable: false,
    });
    expect(ticketFindFirst).toHaveBeenCalledWith({
      where: { organizationId, id: ticketId, assignee: { is: { userId: 'agent-1' } } },
      select: { id: true, customerId: true, customer: { select: { accountUserId: true } } },
    });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ organizationId, ticketId, customerId: 'customer-1' }),
      }),
    );
    expect(auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'cobrowsing.consent_requested' }),
      }),
    );
  });

  it('allows only the ticket customer to grant consent and audits the one-use state transition', async () => {
    const ticketFindFirst = vi.fn().mockResolvedValue({ customerId: 'customer-1' });
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const auditCreate = vi.fn().mockResolvedValue({});
    const prisma = {
      ticket: { findFirst: ticketFindFirst },
      $transaction: async (callback: (tx: never) => unknown) =>
        callback({
          coBrowsingConsent: { updateMany },
          auditEvent: { create: auditCreate },
        } as never),
    };
    const service = new CoBrowsingService(prisma as never);
    await expect(
      service.consent(organizationId, ticketId, requestId, 'customer-user'),
    ).resolves.toEqual({
      status: CoBrowsingConsentStatus.CONSENTED,
      captureAvailable: false,
    });
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: requestId,
          organizationId,
          ticketId,
          status: CoBrowsingConsentStatus.REQUESTED,
          ticket: { is: { customer: { is: { accountUserId: 'customer-user' } } } },
        }),
        data: expect.objectContaining({ status: CoBrowsingConsentStatus.CONSENTED }),
      }),
    );
    expect(auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'cobrowsing.consent_granted',
          actorUserId: 'customer-user',
        }),
      }),
    );
  });

  it('does not permit a customer account to view another customer’s ticket consent state', async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const service = new CoBrowsingService({ ticket: { findFirst } } as never);
    await expect(
      service.listForCustomer(organizationId, ticketId, 'other-customer'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(findFirst).toHaveBeenCalledWith({
      where: {
        organizationId,
        id: ticketId,
        customer: { is: { accountUserId: 'other-customer' } },
      },
      select: { customerId: true },
    });
  });

  it('denies an agent access to an unassigned ticket', async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const service = new CoBrowsingService({ ticket: { findFirst } } as never);
    await expect(
      service.listForStaff(organizationId, ticketId, 'agent-1', OrganizationRole.AGENT),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organizationId, id: ticketId, assignee: { is: { userId: 'agent-1' } } },
      }),
    );
  });
});
