import { describe, expect, it, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { OrganizationRole } from '../src/generated/prisma/enums';
import {
  normalizeOrganizationDomain,
  OrganizationDomainService,
  txtRecordMatchesHash,
} from '../src/organizations/organization-domain.service';
import { hashSecret } from '../src/auth/security';

describe('organization domains and branding foundation', () => {
  it('normalizes IDNs and rejects non-public host forms', () => {
    expect(normalizeOrganizationDomain(' Support.Example.COM. ')).toBe('support.example.com');
    expect(normalizeOrganizationDomain('münich.example.com')).toBe('xn--mnich-kva.example.com');
    for (const value of [
      'localhost',
      'service.local',
      'db.internal',
      '127.0.0.1',
      '*.example.com',
      'https://example.com/path',
    ]) {
      expect(() => normalizeOrganizationDomain(value)).toThrow();
    }
  });

  it('validates TXT records split into multiple DNS chunks', () => {
    const token = 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGH';
    const hash = hashSecret(token);
    expect(txtRecordMatchesHash([['helpflow-verification=abcdef', token.slice(6)]], hash)).toBe(
      true,
    );
    expect(txtRecordMatchesHash([['helpflow-verification=wrong']], hash)).toBe(false);
  });

  it('restricts branding changes to Owner and records updates transactionally', async () => {
    const tx = {
      organization: { update: vi.fn().mockResolvedValue({ id: 'org-1', brandColor: '#5739B7' }) },
      auditEvent: { create: vi.fn().mockResolvedValue({}) },
    };
    const prisma = {
      $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
    };
    const service = new OrganizationDomainService(prisma as never);
    await expect(
      service.updateBranding('org-1', 'user-2', OrganizationRole.ADMIN, '#5739B7'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    await service.updateBranding('org-1', 'owner-1', OrganizationRole.OWNER, '#5739B7');
    expect(tx.auditEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'organization.branding_updated',
        organizationId: 'org-1',
      }),
    });
  });

  it('rejects domain lookups and changes outside the active tenant', async () => {
    const prisma = {
      organizationDomain: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
    };
    const service = new OrganizationDomainService(prisma as never);
    await expect(
      service.verify('org-1', 'owner-1', OrganizationRole.OWNER, 'domain-from-org-2'),
    ).rejects.toThrow('Organization domain not found.');
    expect(prisma.organizationDomain.findFirst).toHaveBeenCalledWith({
      where: { id: 'domain-from-org-2', organizationId: 'org-1' },
      select: { id: true, domain: true, verificationHash: true, verifiedAt: true },
    });
  });
});
