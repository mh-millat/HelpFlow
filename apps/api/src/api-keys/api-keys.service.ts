import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { createSecret, hashSecret } from '../auth/security';
import type { OrganizationPermission } from '../organizations/permissions';

const ALLOWED_SCOPES: OrganizationPermission[] = [
  'organization.read',
  'organization.update',
  'members.read',
  'members.manage',
  'invitations.create',
  'invitations.revoke',
  'support.read',
  'support.create',
  'support.update',
  'support.assign',
  'support.resolve',
  'support.export',
  'support.tags.manage',
  'customers.delete',
  'customers.read',
  'customers.create',
  'customers.update',
  'knowledge.read',
  'knowledge.manage',
  'ai.use',
  'ai.manage',
  'automation.read',
  'automation.manage',
  'sla.read',
  'sla.manage',
  'teams.read',
  'teams.manage',
  'notifications.read',
  'notifications.manage',
  'analytics.read',
  'billing.read',
  'channels.read',
];

@Injectable()
export class ApiKeysService {
  constructor(private readonly prisma: PrismaService) {}

  async list(organizationId: string) {
    return {
      keys: await this.prisma.organizationApiKey.findMany({
        where: { organizationId },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          prefix: true,
          scopes: true,
          expiresAt: true,
          lastUsedAt: true,
          revokedAt: true,
          createdAt: true,
          rotatedFromId: true,
        },
      }),
    };
  }

  async create(
    organizationId: string,
    createdByUserId: string,
    name: string,
    scopes: string[],
    expiresAtInput: string,
  ) {
    const expiresAt = new Date(expiresAtInput);
    if (!Number.isFinite(expiresAt.getTime()) || expiresAt <= new Date())
      throw new BadRequestException('API key expiry must be in the future.');
    if (
      !scopes.length ||
      scopes.some((scope) => !ALLOWED_SCOPES.includes(scope as OrganizationPermission))
    )
      throw new BadRequestException('Choose one or more supported API scopes.');
    const secret = `hf_live_${createSecret()}`;
    const key = await this.prisma.$transaction(async (tx) => {
      const created = await tx.organizationApiKey.create({
        data: {
          organizationId,
          createdByUserId,
          name: name.trim(),
          prefix: secret.slice(0, 16),
          tokenHash: hashSecret(secret),
          scopes,
          expiresAt,
        },
        select: {
          id: true,
          name: true,
          prefix: true,
          scopes: true,
          expiresAt: true,
          createdAt: true,
        },
      });
      await tx.auditEvent.create({
        data: {
          organizationId,
          actorUserId: createdByUserId,
          action: 'api_key.created',
          targetType: 'organization_api_key',
          targetId: created.id,
        },
      });
      return created;
    });
    return { key, secret };
  }

  async revoke(organizationId: string, keyId: string, actorUserId: string) {
    await this.prisma.$transaction(async (tx) => {
      const result = await tx.organizationApiKey.updateMany({
        where: { id: keyId, organizationId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (result.count !== 1) throw new NotFoundException('API key not found.');
      await tx.auditEvent.create({
        data: {
          organizationId,
          actorUserId,
          action: 'api_key.revoked',
          targetType: 'organization_api_key',
          targetId: keyId,
        },
      });
    });
    return { revoked: true };
  }

  async rotate(organizationId: string, keyId: string, actorUserId: string, expiresAtInput: string) {
    const expiresAt = new Date(expiresAtInput);
    if (!Number.isFinite(expiresAt.getTime()) || expiresAt <= new Date())
      throw new BadRequestException('API key expiry must be in the future.');
    const secret = `hf_live_${createSecret()}`;
    return this.prisma.$transaction(async (tx) => {
      const previous = await tx.organizationApiKey.findFirst({
        where: { id: keyId, organizationId, revokedAt: null },
        select: { id: true, name: true, scopes: true },
      });
      if (!previous) throw new NotFoundException('API key not found.');
      const revoked = await tx.organizationApiKey.updateMany({
        where: { id: previous.id, organizationId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (revoked.count !== 1) throw new NotFoundException('API key not found.');
      const key = await tx.organizationApiKey.create({
        data: {
          organizationId,
          createdByUserId: actorUserId,
          rotatedFromId: previous.id,
          name: previous.name,
          prefix: secret.slice(0, 16),
          tokenHash: hashSecret(secret),
          scopes: previous.scopes,
          expiresAt,
        },
        select: {
          id: true,
          name: true,
          prefix: true,
          scopes: true,
          expiresAt: true,
          createdAt: true,
          rotatedFromId: true,
        },
      });
      await tx.auditEvent.create({
        data: {
          organizationId,
          actorUserId,
          action: 'api_key.rotated',
          targetType: 'organization_api_key',
          targetId: key.id,
        },
      });
      return { key, secret, revokedKeyId: previous.id };
    });
  }
}
