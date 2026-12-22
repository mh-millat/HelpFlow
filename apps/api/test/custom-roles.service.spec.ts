import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { OrganizationRole } from '../src/generated/prisma/enums';
import { CustomRolesService } from '../src/organizations/custom-roles.service';

const orgId = 'org-a';
const roleId = 'role-a';
const ownerId = 'owner-a';

describe('Owner-managed additive custom roles', () => {
  it('only permits organization Owners to manage custom roles', async () => {
    const service = new CustomRolesService({} as never);
    await expect(service.list(orgId, OrganizationRole.ADMIN)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('deduplicates permissions, stores tenant scope and audits creation', async () => {
    const create = vi.fn().mockResolvedValue({
      id: roleId,
      name: 'Ticket helper',
      permissions: ['support.read'],
    });
    const auditCreate = vi.fn().mockResolvedValue({});
    const tx = { customRole: { create }, auditEvent: { create: auditCreate } };
    const service = new CustomRolesService({
      $transaction: (operation: (value: typeof tx) => unknown) => operation(tx),
    } as never);

    await service.create(orgId, ownerId, OrganizationRole.OWNER, {
      name: ' Ticket helper ',
      permissions: ['support.read', 'support.read'],
    });

    expect(create.mock.calls[0][0].data).toEqual({
      organizationId: orgId,
      name: 'Ticket helper',
      permissions: ['support.read'],
    });
    expect(auditCreate.mock.calls[0][0].data).toMatchObject({
      organizationId: orgId,
      actorUserId: ownerId,
      action: 'custom_role.created',
    });
  });

  it('never allows custom roles to transfer organization ownership', async () => {
    const service = new CustomRolesService({} as never);
    await expect(
      service.create(orgId, ownerId, OrganizationRole.OWNER, {
        name: 'Delegated owner',
        permissions: ['ownership.transfer'],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects unsupported permissions before database writes', async () => {
    const create = vi.fn();
    const service = new CustomRolesService({ customRole: { create } } as never);
    await expect(
      service.create(orgId, ownerId, OrganizationRole.OWNER, {
        name: 'Untrusted',
        permissions: ['root.access'],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(create).not.toHaveBeenCalled();
  });

  it('prevents assignment to Owner or Customer memberships', async () => {
    const findFirst = vi
      .fn()
      .mockResolvedValue({ id: 'membership-a', role: OrganizationRole.OWNER });
    const tx = { membership: { findFirst }, customRole: { findFirst: vi.fn() } };
    const service = new CustomRolesService({
      $transaction: (operation: (value: typeof tx) => unknown) => operation(tx),
    } as never);
    await expect(
      service.assign(orgId, ownerId, OrganizationRole.OWNER, 'membership-a', roleId),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.customRole.findFirst).not.toHaveBeenCalled();
  });

  it('requires the role and membership to belong to the same organization', async () => {
    const membershipFind = vi
      .fn()
      .mockResolvedValue({ id: 'membership-a', role: OrganizationRole.AGENT });
    const customRoleFind = vi.fn().mockResolvedValue(null);
    const tx = {
      membership: { findFirst: membershipFind },
      customRole: { findFirst: customRoleFind },
    };
    const service = new CustomRolesService({
      $transaction: (operation: (value: typeof tx) => unknown) => operation(tx),
    } as never);
    await expect(
      service.assign(orgId, ownerId, OrganizationRole.OWNER, 'membership-a', 'role-from-org-b'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(membershipFind.mock.calls[0][0].where).toMatchObject({
      id: 'membership-a',
      organizationId: orgId,
    });
    expect(customRoleFind.mock.calls[0][0].where).toMatchObject({
      id: 'role-from-org-b',
      organizationId: orgId,
    });
  });

  it('detaches assigned members in the same transaction before deleting a role', async () => {
    const detach = vi.fn().mockResolvedValue({ count: 2 });
    const deleteMany = vi.fn().mockResolvedValue({ count: 1 });
    const auditCreate = vi.fn().mockResolvedValue({});
    const tx = {
      membership: { updateMany: detach },
      customRole: { deleteMany },
      auditEvent: { create: auditCreate },
    };
    const service = new CustomRolesService({
      $transaction: (operation: (value: typeof tx) => unknown) => operation(tx),
    } as never);

    await service.remove(orgId, ownerId, OrganizationRole.OWNER, roleId);

    expect(detach.mock.calls[0][0]).toEqual({
      where: { organizationId: orgId, customRoleId: roleId },
      data: { customRoleId: null },
    });
    expect(deleteMany.mock.calls[0][0].where).toEqual({ id: roleId, organizationId: orgId });
    expect(auditCreate.mock.calls[0][0].data.action).toBe('custom_role.deleted');
  });
});
