import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { OrganizationRole } from '../generated/prisma/enums';
import { PrismaService } from '../database/prisma.service';
import {
  isOrganizationPermission,
  PERMISSION_KEY,
  ROLE_PERMISSIONS,
  type OrganizationPermission,
} from './permissions';
import type { AuthenticatedRequest } from '../auth/auth.types';

export interface ScopedRequest extends AuthenticatedRequest {
  membership: {
    id: string;
    organizationId: string;
    role: OrganizationRole;
    effectivePermissions: readonly OrganizationPermission[];
  };
}

@Injectable()
export class OrganizationGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const permission = this.reflector.getAllAndOverride<OrganizationPermission>(PERMISSION_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!permission) throw new ForbiddenException('Organization permission is not configured.');
    const request = context.switchToHttp().getRequest<ScopedRequest>();
    const rawOrganizationId = request.params.organizationId;
    const organizationId = typeof rawOrganizationId === 'string' ? rawOrganizationId : '';
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        organizationId,
      )
    ) {
      throw new NotFoundException('Organization not found.');
    }
    const membership = await this.prisma.membership.findUnique({
      where: { organizationId_userId: { organizationId, userId: request.user.id } },
      select: {
        id: true,
        organizationId: true,
        role: true,
        customRole: { select: { permissions: true } },
        organization: { select: { deletedAt: true } },
      },
    });
    if (!membership) throw new NotFoundException('Organization not found.');
    const routePath = request.route?.path;
    const deletionRecoveryRoute =
      typeof routePath === 'string' && /\/deletion\/(?:status|restore)$/.test(routePath);
    if (membership.organization.deletedAt && !deletionRecoveryRoute)
      throw new NotFoundException('Organization not found.');
    const customPermissions =
      membership.customRole?.permissions.filter(isOrganizationPermission) ?? [];
    const effectivePermissions = [
      ...new Set([...ROLE_PERMISSIONS[membership.role], ...customPermissions]),
    ];
    if (
      !effectivePermissions.includes(permission) ||
      (request.apiKey &&
        (request.apiKey.organizationId !== organizationId ||
          !request.apiKey.scopes.includes(permission)))
    ) {
      throw new ForbiddenException('You do not have permission to perform this action.');
    }
    request.membership = { ...membership, effectivePermissions };
    return true;
  }
}
