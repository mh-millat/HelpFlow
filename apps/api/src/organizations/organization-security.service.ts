import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { OrganizationRole } from '../generated/prisma/enums';
import { PrismaService } from '../database/prisma.service';

@Injectable()
export class OrganizationSecurityService {
  constructor(private readonly prisma: PrismaService) {}

  async mfaPolicy(organizationId: string, actorRole: OrganizationRole) {
    if (actorRole !== OrganizationRole.OWNER)
      throw new ForbiddenException('Only the organization Owner can view this security policy.');
    const policy = await this.prisma.organizationMfaPolicy.findUnique({
      where: { organizationId },
      select: { enforcedAfter: true, updatedAt: true },
    });
    return policy ?? { enforcedAfter: null, updatedAt: null };
  }

  async updateMfaPolicy(
    organizationId: string,
    actorUserId: string,
    actorRole: OrganizationRole,
    enforcedAfter: string | null,
  ) {
    if (actorRole !== OrganizationRole.OWNER)
      throw new ForbiddenException('Only the organization Owner can update this security policy.');
    const parsedDate = enforcedAfter === null ? null : new Date(enforcedAfter);
    if (parsedDate && !Number.isFinite(parsedDate.getTime()))
      throw new BadRequestException('Invalid MFA enforcement date.');
    return this.prisma.$transaction(async (tx) => {
      const policy = await tx.organizationMfaPolicy.upsert({
        where: { organizationId },
        create: { organizationId, enforcedAfter: parsedDate },
        update: { enforcedAfter: parsedDate },
        select: { enforcedAfter: true, updatedAt: true },
      });
      await tx.auditEvent.create({
        data: {
          organizationId,
          actorUserId,
          action: parsedDate
            ? 'organization.mfa_enforcement_scheduled'
            : 'organization.mfa_enforcement_disabled',
          targetType: 'organization_mfa_policy',
          targetId: organizationId,
        },
      });
      return policy;
    });
  }
}
