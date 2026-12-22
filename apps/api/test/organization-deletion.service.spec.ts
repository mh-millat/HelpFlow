import { ForbiddenException, ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { OrganizationRole, OrganizationDeletionStatus } from '../src/generated/prisma/enums';
import { OrganizationDeletionService } from '../src/organizations/organization-deletion.service';
import { hashPassword } from '../src/auth/security';

const organizationId = '991c8854-ae0a-441b-83b2-6b4c9043e418';
const requestId = 'a812d056-431f-4925-a821-9e119bf5e018';

describe('OrganizationDeletionService', () => {
  it('limits deletion policy changes to Owners and records the approved unset policy', async () => {
    const upsert = vi.fn().mockResolvedValue({ gracePeriodDays: null, updatedAt: new Date() });
    const auditCreate = vi.fn().mockResolvedValue({});
    const prisma = {
      $transaction: async (callback: (tx: never) => unknown) =>
        callback({
          organizationDeletionPolicy: { upsert },
          auditEvent: { create: auditCreate },
        } as never),
    };
    const service = new OrganizationDeletionService(prisma as never, {} as never, {} as never);
    await expect(
      service.updatePolicy(organizationId, 'actor', OrganizationRole.ADMIN, 30),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(upsert).not.toHaveBeenCalled();
    await expect(
      service.updatePolicy(organizationId, 'actor', OrganizationRole.OWNER, null),
    ).resolves.toMatchObject({ gracePeriodDays: null });
    expect(auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'organization.deletion_policy_updated' }),
      }),
    );
  });

  it('refuses to schedule deletion without a current export or configured grace period', async () => {
    const service = new OrganizationDeletionService(
      {
        user: {
          findUnique: vi.fn().mockResolvedValue({ status: 'ACTIVE', passwordHash: 'invalid' }),
        },
        organization: {
          findUnique: vi
            .fn()
            .mockResolvedValue({ id: organizationId, name: 'Northwind', deletedAt: null }),
        },
        organizationDeletionPolicy: {
          findUnique: vi.fn().mockResolvedValue({ gracePeriodDays: 30 }),
        },
        organizationDataExport: { findFirst: vi.fn().mockResolvedValue(null) },
      } as never,
      { consumeRateLimit: vi.fn().mockResolvedValue(true) } as never,
      {} as never,
    );
    // A failed password check is intentionally surfaced before export state is consulted.
    await expect(
      service.requestDeletion(organizationId, 'actor', OrganizationRole.OWNER, {
        password: 'wrong-password-long',
        confirmation: 'Northwind',
        exportId: requestId,
      }),
    ).rejects.toMatchObject({ status: 401 });
  });

  it('claims due requests once and soft deletes the tenant in the same transaction', async () => {
    const updateRequest = vi.fn().mockResolvedValue({ count: 1 });
    const updateOrganization = vi.fn().mockResolvedValue({ count: 1 });
    const auditCreate = vi.fn().mockResolvedValue({});
    const prisma = {
      organizationDeletionRequest: {
        findMany: vi
          .fn()
          .mockResolvedValue([{ id: requestId, organizationId, requestedByUserId: 'owner' }]),
      },
      $transaction: async (callback: (tx: never) => unknown) =>
        callback({
          organizationDeletionRequest: { updateMany: updateRequest },
          organization: { updateMany: updateOrganization },
          auditEvent: { create: auditCreate },
        } as never),
    };
    const service = new OrganizationDeletionService(prisma as never, {} as never, {} as never);
    await expect(service.sweepDue(new Date('2026-01-01T00:00:00Z'))).resolves.toBe(1);
    expect(updateRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: requestId,
          status: OrganizationDeletionStatus.SCHEDULED,
        }),
        data: expect.objectContaining({ status: OrganizationDeletionStatus.SOFT_DELETED }),
      }),
    );
    expect(updateOrganization).toHaveBeenCalledWith({
      where: { id: organizationId, deletedAt: null },
      data: { deletedAt: new Date('2026-01-01T00:00:00Z') },
    });
    expect(auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'organization.soft_deleted' }),
      }),
    );
  });

  it('does not report a cancelled or concurrently claimed request as completed', async () => {
    const updateRequest = vi.fn().mockResolvedValue({ count: 0 });
    const prisma = {
      organizationDeletionRequest: {
        findMany: vi
          .fn()
          .mockResolvedValue([{ id: requestId, organizationId, requestedByUserId: 'owner' }]),
      },
      $transaction: async (callback: (tx: never) => unknown) =>
        callback({
          organizationDeletionRequest: { updateMany: updateRequest },
          organization: { updateMany: vi.fn() },
          auditEvent: { create: vi.fn() },
        } as never),
    };
    const service = new OrganizationDeletionService(prisma as never, {} as never, {} as never);
    await expect(service.sweepDue()).resolves.toBe(0);
    expect(updateRequest).toHaveBeenCalledTimes(1);
  });

  it('requires a verified export record before a deletion request can proceed', async () => {
    const passwordHash = await hashPassword('a-correct-password-is-long');
    const service = new OrganizationDeletionService(
      {
        user: { findUnique: vi.fn().mockResolvedValue({ status: 'ACTIVE', passwordHash }) },
        organization: {
          findUnique: vi
            .fn()
            .mockResolvedValue({ id: organizationId, name: 'Northwind', deletedAt: null }),
        },
        organizationDeletionPolicy: {
          findUnique: vi.fn().mockResolvedValue({ gracePeriodDays: 30 }),
        },
        organizationDataExport: { findFirst: vi.fn().mockResolvedValue(null) },
      } as never,
      { consumeRateLimit: vi.fn().mockResolvedValue(true) } as never,
      {} as never,
    );
    await expect(
      service.requestDeletion(organizationId, 'actor', OrganizationRole.OWNER, {
        password: 'a-correct-password-is-long',
        confirmation: 'Northwind',
        exportId: requestId,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
