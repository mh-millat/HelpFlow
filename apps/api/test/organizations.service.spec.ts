import { describe, expect, it, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { OrganizationRole } from '../src/generated/prisma/enums';
import { OrganizationsService } from '../src/organizations/organizations.service';

describe('organization membership lifecycle', () => {
  it('does not allow Admin to invite Supervisor', async () => {
    const prisma = {};
    const redis = { consumeRateLimit: vi.fn() };
    const email = { send: vi.fn() };
    const service = new OrganizationsService(prisma as never, redis as never, email as never);
    await expect(
      service.invite(
        'admin',
        OrganizationRole.ADMIN,
        'org',
        new Date(),
        'new@example.test',
        OrganizationRole.SUPERVISOR,
        'ip',
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(redis.consumeRateLimit).not.toHaveBeenCalled();
    expect(email.send).not.toHaveBeenCalled();
  });

  it('does not allow Admin to promote or remove roles above Agent and Viewer', async () => {
    const prisma = {
      membership: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'member-1',
          userId: 'target-user',
          role: OrganizationRole.SUPERVISOR,
        }),
        update: vi.fn(),
        delete: vi.fn(),
      },
    };
    const service = new OrganizationsService(prisma as never, {} as never, {} as never);
    await expect(
      service.updateMemberRole(
        'admin',
        'org',
        'member-1',
        OrganizationRole.AGENT,
        OrganizationRole.ADMIN,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.removeMember('admin', 'org', 'member-1', OrganizationRole.ADMIN),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.membership.update).not.toHaveBeenCalled();
    expect(prisma.membership.delete).not.toHaveBeenCalled();
  });

  it('accepts an invitation only for its intended email and claims it once in a transaction', async () => {
    const invitation = {
      id: 'invitation-1',
      organizationId: 'org-1',
      email: 'person@example.test',
      role: OrganizationRole.AGENT,
      expiresAt: new Date(Date.now() + 60_000),
      acceptedAt: null,
      revokedAt: null,
      organization: { deletedAt: null },
    };
    const claimedUpdate = vi.fn().mockResolvedValue({ count: 1 });
    const createMembership = vi.fn().mockResolvedValue({});
    const createAudit = vi.fn().mockResolvedValue({});
    const transaction = vi.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({
        invitation: { updateMany: claimedUpdate },
        membership: { create: createMembership },
        auditEvent: { create: createAudit },
      }),
    );
    const prisma = {
      invitation: { findUnique: vi.fn().mockResolvedValue(invitation) },
      $transaction: transaction,
    };
    const redis = { consumeRateLimit: vi.fn().mockResolvedValue(true) };
    const serviceWithLimit = new OrganizationsService(prisma as never, redis as never, {} as never);
    await expect(
      serviceWithLimit.acceptInvitation('user-1', 'wrong@example.test', new Date(), 'token', 'ip'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(transaction).not.toHaveBeenCalled();
    const result = await serviceWithLimit.acceptInvitation(
      'user-1',
      invitation.email,
      new Date(),
      'token',
      'ip',
    );
    expect(result).toEqual({
      organizationId: invitation.organizationId,
      role: OrganizationRole.AGENT,
    });
    expect(claimedUpdate).toHaveBeenCalledOnce();
    expect(createMembership).toHaveBeenCalledWith({
      data: {
        organizationId: invitation.organizationId,
        userId: 'user-1',
        role: OrganizationRole.AGENT,
      },
    });
  });

  it('transfers ownership transactionally and demotes the previous Owner to Admin', async () => {
    const target = { id: 'target-membership', userId: 'next-owner', role: OrganizationRole.VIEWER };
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const update = vi.fn().mockResolvedValue({});
    const createAudit = vi.fn().mockResolvedValue({});
    const transaction = vi.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({
        membership: { updateMany, update },
        auditEvent: { create: createAudit },
      }),
    );
    const prisma = {
      membership: { findUnique: vi.fn().mockResolvedValue(target) },
      $transaction: transaction,
    };
    const service = new OrganizationsService(prisma as never, {} as never, {} as never);
    await service.transferOwnership('current-owner', 'org-1', 'next-owner');
    expect(updateMany).toHaveBeenCalledWith({
      where: { organizationId: 'org-1', userId: 'current-owner', role: OrganizationRole.OWNER },
      data: { role: OrganizationRole.ADMIN },
    });
    expect(update).toHaveBeenCalledWith({
      where: { id: target.id },
      data: { role: OrganizationRole.OWNER },
    });
    expect(transaction).toHaveBeenCalledOnce();
  });

  it('rolls back the invitation record and skips audit logging when email delivery fails', async () => {
    const deleteMany = vi.fn().mockResolvedValue({ count: 1 });
    const createAudit = vi.fn();
    const prisma = {
      membership: { findFirst: vi.fn().mockResolvedValue(null) },
      invitation: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({
          id: 'inv-fail-1',
          organization: { name: 'Tech Support BD' },
        }),
        deleteMany,
      },
      auditEvent: { create: createAudit },
    };
    const redis = { consumeRateLimit: vi.fn().mockResolvedValue(true) };
    const email = { send: vi.fn().mockRejectedValue(new Error('Provider unavailable')) };
    const service = new OrganizationsService(prisma as never, redis as never, email as never);

    await expect(
      service.invite(
        'owner-1',
        OrganizationRole.OWNER,
        'org-1',
        new Date(),
        'agent@example.test',
        OrganizationRole.AGENT,
        'ip',
      ),
    ).rejects.toThrow('Provider unavailable');

    expect(deleteMany).toHaveBeenCalledWith({ where: { id: 'inv-fail-1' } });
    expect(createAudit).not.toHaveBeenCalled();
  });
});
