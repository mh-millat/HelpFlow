import { resolveTxt } from 'node:dns/promises';
import { domainToASCII } from 'node:url';
import { isIP } from 'node:net';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrganizationRole } from '../generated/prisma/enums';
import { PrismaService } from '../database/prisma.service';
import { createSecret, hashSecret } from '../auth/security';

export function normalizeOrganizationDomain(value: string): string {
  const input = value.trim().replace(/\.$/, '').toLowerCase();
  const domain = domainToASCII(input);
  if (
    !domain ||
    domain.length > 253 ||
    domain.includes('*') ||
    domain === 'localhost' ||
    domain.endsWith('.localhost') ||
    domain.endsWith('.local') ||
    domain.endsWith('.internal') ||
    domain.endsWith('.test') ||
    domain.endsWith('.invalid') ||
    domain.endsWith('.example') ||
    isIP(domain) ||
    !domain.includes('.') ||
    domain
      .split('.')
      .some(
        (label) => !label || label.length > 63 || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label),
      )
  ) {
    throw new BadRequestException('Enter a valid public DNS domain without a scheme or path.');
  }
  return domain;
}

export function txtRecordMatchesHash(records: string[][], expectedHash: string): boolean {
  return records.some((chunks) => {
    const value = chunks.join('');
    const match = /^helpflow-verification=([A-Za-z0-9_-]{40,60})$/.exec(value);
    return Boolean(match && hashSecret(match[1]) === expectedHash);
  });
}

@Injectable()
export class OrganizationDomainService {
  constructor(private readonly prisma: PrismaService) {}

  private requireOwner(role: OrganizationRole) {
    if (role !== OrganizationRole.OWNER)
      throw new ForbiddenException('Only the organization Owner may manage branding and domains.');
  }

  async branding(organizationId: string) {
    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { id: true, name: true, brandColor: true },
    });
    if (!organization) throw new NotFoundException('Organization not found.');
    return organization;
  }

  async widgetSettings(organizationId: string, role: OrganizationRole) {
    this.requireOwner(role);
    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { widgetIdentityLinkingEnabled: true },
    });
    if (!organization) throw new NotFoundException('Organization not found.');
    return { identityLinkingEnabled: organization.widgetIdentityLinkingEnabled };
  }

  async updateWidgetSettings(
    organizationId: string,
    actorUserId: string,
    role: OrganizationRole,
    identityLinkingEnabled: boolean,
  ) {
    this.requireOwner(role);
    const updated = await this.prisma.$transaction(async (tx) => {
      const organization = await tx.organization.update({
        where: { id: organizationId },
        data: { widgetIdentityLinkingEnabled: identityLinkingEnabled },
        select: { widgetIdentityLinkingEnabled: true },
      });
      await tx.auditEvent.create({
        data: {
          organizationId,
          actorUserId,
          action: 'organization.widget_identity_linking_updated',
          targetType: 'organization',
          targetId: organizationId,
        },
      });
      return organization;
    });
    return { identityLinkingEnabled: updated.widgetIdentityLinkingEnabled };
  }

  async updateBranding(
    organizationId: string,
    actorUserId: string,
    role: OrganizationRole,
    brandColor: string | null | undefined,
  ) {
    this.requireOwner(role);
    const organization = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.organization.update({
        where: { id: organizationId },
        data: { brandColor },
        select: { id: true, name: true, brandColor: true },
      });
      await tx.auditEvent.create({
        data: {
          organizationId,
          actorUserId,
          action: 'organization.branding_updated',
          targetType: 'organization',
          targetId: organizationId,
        },
      });
      return updated;
    });
    return organization;
  }

  async list(organizationId: string, role: OrganizationRole) {
    this.requireOwner(role);
    const domains = await this.prisma.organizationDomain.findMany({
      where: { organizationId },
      select: { id: true, domain: true, verifiedAt: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    });
    return { domains };
  }

  async beginVerification(
    organizationId: string,
    actorUserId: string,
    role: OrganizationRole,
    input: string,
  ) {
    this.requireOwner(role);
    const domain = normalizeOrganizationDomain(input);
    const token = createSecret();
    try {
      const record = await this.prisma.organizationDomain.create({
        data: { organizationId, domain, verificationHash: hashSecret(token) },
        select: { id: true, domain: true, createdAt: true },
      });
      await this.prisma.auditEvent.create({
        data: {
          organizationId,
          actorUserId,
          action: 'organization.domain_verification_started',
          targetType: 'organization_domain',
          targetId: record.id,
        },
      });
      return {
        ...record,
        recordName: `_helpflow-verification.${domain}`,
        recordValue: `helpflow-verification=${token}`,
      };
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002')
        throw new ConflictException('This domain is already registered.');
      throw error;
    }
  }

  async verify(
    organizationId: string,
    actorUserId: string,
    role: OrganizationRole,
    domainId: string,
  ) {
    this.requireOwner(role);
    const record = await this.prisma.organizationDomain.findFirst({
      where: { id: domainId, organizationId },
      select: { id: true, domain: true, verificationHash: true, verifiedAt: true },
    });
    if (!record) throw new NotFoundException('Organization domain not found.');
    if (record.verifiedAt)
      return { id: record.id, domain: record.domain, verifiedAt: record.verifiedAt };
    let records: string[][];
    try {
      records = await resolveTxt(`_helpflow-verification.${record.domain}`);
    } catch {
      throw new ConflictException('The verification TXT record could not be found yet.');
    }
    if (!txtRecordMatchesHash(records, record.verificationHash))
      throw new ConflictException('The verification TXT record does not match.');
    const verifiedAt = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.organizationDomain.updateMany({
        where: {
          id: record.id,
          organizationId,
          verifiedAt: null,
          verificationHash: record.verificationHash,
        },
        data: { verifiedAt },
      });
      if (updated.count === 1) {
        await tx.auditEvent.create({
          data: {
            organizationId,
            actorUserId,
            action: 'organization.domain_verified',
            targetType: 'organization_domain',
            targetId: record.id,
          },
        });
      }
      return tx.organizationDomain.findFirst({
        where: { id: record.id, organizationId },
        select: { id: true, domain: true, verifiedAt: true },
      });
    });
    if (!result) throw new NotFoundException('Organization domain not found.');
    return result;
  }

  async remove(
    organizationId: string,
    actorUserId: string,
    role: OrganizationRole,
    domainId: string,
  ) {
    this.requireOwner(role);
    const result = await this.prisma.$transaction(async (tx) => {
      const deleted = await tx.organizationDomain.deleteMany({
        where: { id: domainId, organizationId },
      });
      if (!deleted.count) throw new NotFoundException('Organization domain not found.');
      await tx.auditEvent.create({
        data: {
          organizationId,
          actorUserId,
          action: 'organization.domain_removed',
          targetType: 'organization_domain',
          targetId: domainId,
        },
      });
      return { deleted: true };
    });
    return result;
  }
}
