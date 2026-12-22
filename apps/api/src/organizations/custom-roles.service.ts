import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrganizationRole } from '../generated/prisma/enums';
import { PrismaService } from '../database/prisma.service';
import { isOrganizationPermission, type OrganizationPermission } from './permissions';

const OWNER_ONLY_PERMISSION: OrganizationPermission = 'ownership.transfer';

@Injectable()
export class CustomRolesService {
  constructor(private readonly prisma: PrismaService) {}

  private requireOwner(role: OrganizationRole) {
    if (role !== OrganizationRole.OWNER)
      throw new ForbiddenException('Only the organization Owner can manage custom roles.');
  }

  private validatePermissions(values: string[]): OrganizationPermission[] {
    const unique = [...new Set(values)];
    if (unique.some((value) => !isOrganizationPermission(value)))
      throw new BadRequestException('The custom role contains an unsupported permission.');
    if (unique.includes(OWNER_ONLY_PERMISSION))
      throw new BadRequestException('Ownership transfer cannot be granted through a custom role.');
    return unique as OrganizationPermission[];
  }

  async list(organizationId: string, actorRole: OrganizationRole) {
    this.requireOwner(actorRole);
    const roles = await this.prisma.customRole.findMany({
      where: { organizationId },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: { id: true, name: true, permissions: true, createdAt: true, updatedAt: true },
    });
    return { roles };
  }

  async create(
    organizationId: string,
    actorUserId: string,
    actorRole: OrganizationRole,
    input: { name: string; permissions: string[] },
  ) {
    this.requireOwner(actorRole);
    const name = input.name.trim();
    if (!name || name.length > 60)
      throw new BadRequestException('Choose a role name (1–60 characters).');
    const permissions = this.validatePermissions(input.permissions);
    try {
      const role = await this.prisma.$transaction(async (tx) => {
        const created = await tx.customRole.create({
          data: { organizationId, name, permissions },
          select: { id: true, name: true, permissions: true, createdAt: true, updatedAt: true },
        });
        await tx.auditEvent.create({
          data: {
            organizationId,
            actorUserId,
            action: 'custom_role.created',
            targetType: 'custom_role',
            targetId: created.id,
          },
        });
        return created;
      });
      return { role };
    } catch (error) {
      if (this.isUniqueConflict(error))
        throw new ConflictException('A custom role with this name already exists.');
      throw error;
    }
  }

  async update(
    organizationId: string,
    actorUserId: string,
    actorRole: OrganizationRole,
    roleId: string,
    input: { name?: string; permissions?: string[] },
  ) {
    this.requireOwner(actorRole);
    if (input.name === undefined && input.permissions === undefined)
      throw new BadRequestException('Provide a role name or permission list.');
    const name = input.name?.trim();
    if (name !== undefined && (!name || name.length > 60))
      throw new BadRequestException('Choose a role name (1–60 characters).');
    const data = {
      ...(name !== undefined ? { name } : {}),
      ...(input.permissions !== undefined
        ? { permissions: this.validatePermissions(input.permissions) }
        : {}),
    };
    try {
      return await this.prisma.$transaction(async (tx) => {
        const changed = await tx.customRole.updateMany({
          where: { id: roleId, organizationId },
          data,
        });
        if (changed.count !== 1) throw new NotFoundException('Custom role not found.');
        const role = await tx.customRole.findFirstOrThrow({
          where: { id: roleId, organizationId },
          select: { id: true, name: true, permissions: true, createdAt: true, updatedAt: true },
        });
        await tx.auditEvent.create({
          data: {
            organizationId,
            actorUserId,
            action: 'custom_role.updated',
            targetType: 'custom_role',
            targetId: roleId,
          },
        });
        return { role };
      });
    } catch (error) {
      if (this.isUniqueConflict(error))
        throw new ConflictException('A custom role with this name already exists.');
      throw error;
    }
  }

  async remove(
    organizationId: string,
    actorUserId: string,
    actorRole: OrganizationRole,
    roleId: string,
  ) {
    this.requireOwner(actorRole);
    return this.prisma.$transaction(async (tx) => {
      await tx.membership.updateMany({
        where: { organizationId, customRoleId: roleId },
        data: { customRoleId: null },
      });
      const changed = await tx.customRole.deleteMany({ where: { id: roleId, organizationId } });
      if (changed.count !== 1) throw new NotFoundException('Custom role not found.');
      await tx.auditEvent.create({
        data: {
          organizationId,
          actorUserId,
          action: 'custom_role.deleted',
          targetType: 'custom_role',
          targetId: roleId,
        },
      });
      return { message: 'Custom role deleted.' };
    });
  }

  async assign(
    organizationId: string,
    actorUserId: string,
    actorRole: OrganizationRole,
    membershipId: string,
    customRoleId: string | null,
  ) {
    this.requireOwner(actorRole);
    return this.prisma.$transaction(async (tx) => {
      const membership = await tx.membership.findFirst({
        where: { id: membershipId, organizationId },
        select: { id: true, role: true },
      });
      if (!membership) throw new NotFoundException('Organization member not found.');
      if (
        membership.role === OrganizationRole.OWNER ||
        membership.role === OrganizationRole.CUSTOMER
      )
        throw new ForbiddenException(
          'Custom roles can be assigned only to non-owner staff members.',
        );
      if (customRoleId) {
        const role = await tx.customRole.findFirst({
          where: { id: customRoleId, organizationId },
          select: { id: true },
        });
        if (!role) throw new NotFoundException('Custom role not found.');
      }
      await tx.membership.updateMany({
        where: { id: membership.id, organizationId },
        data: { customRoleId },
      });
      await tx.auditEvent.create({
        data: {
          organizationId,
          actorUserId,
          action: customRoleId ? 'custom_role.assigned' : 'custom_role.removed',
          targetType: 'membership',
          targetId: membership.id,
        },
      });
      return { message: customRoleId ? 'Custom role assigned.' : 'Custom role removed.' };
    });
  }

  private isUniqueConflict(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002';
  }
}
