import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { OrganizationRole } from '../src/generated/prisma/enums';
import { OrganizationSecurityService } from '../src/organizations/organization-security.service';

describe('Owner-managed organization MFA policy', () => {
  it('denies policy changes by Admins', async () => {
    const service = new OrganizationSecurityService({} as never);
    await expect(
      service.updateMfaPolicy('org-a', 'admin-a', OrganizationRole.ADMIN, null),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('stores the Owner-selected enrollment enforcement time and audits it', async () => {
    const upsert = vi.fn().mockResolvedValue({ enforcedAfter: new Date('2027-01-01T00:00:00Z') });
    const auditCreate = vi.fn().mockResolvedValue({});
    const tx = { organizationMfaPolicy: { upsert }, auditEvent: { create: auditCreate } };
    const service = new OrganizationSecurityService({
      $transaction: (operation: (value: typeof tx) => unknown) => operation(tx),
    } as never);

    await service.updateMfaPolicy(
      'org-a',
      'owner-a',
      OrganizationRole.OWNER,
      '2027-01-01T00:00:00.000Z',
    );

    expect(upsert.mock.calls[0][0].where).toEqual({ organizationId: 'org-a' });
    expect(upsert.mock.calls[0][0].create.enforcedAfter).toEqual(
      new Date('2027-01-01T00:00:00.000Z'),
    );
    expect(auditCreate.mock.calls[0][0].data).toMatchObject({
      organizationId: 'org-a',
      actorUserId: 'owner-a',
      action: 'organization.mfa_enforcement_scheduled',
    });
  });

  it('disables enforcement only when an Owner explicitly clears the date', async () => {
    const upsert = vi.fn().mockResolvedValue({ enforcedAfter: null });
    const tx = { organizationMfaPolicy: { upsert }, auditEvent: { create: vi.fn() } };
    const service = new OrganizationSecurityService({
      $transaction: (operation: (value: typeof tx) => unknown) => operation(tx),
    } as never);

    await service.updateMfaPolicy('org-a', 'owner-a', OrganizationRole.OWNER, null);

    expect(upsert.mock.calls[0][0].update).toEqual({ enforcedAfter: null });
  });
});
