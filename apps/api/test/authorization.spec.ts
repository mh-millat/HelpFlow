import { describe, expect, it } from 'vitest';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { OrganizationRole } from '../src/generated/prisma/enums';
import { OrganizationGuard } from '../src/organizations/organization.guard';
import { ROLE_PERMISSIONS, type OrganizationPermission } from '../src/organizations/permissions';

const organizationId = 'db942f29-3ea2-4502-8b24-4196976f8d01';
const userId = '70f135a3-f9a4-4d16-9b82-37a988d0d11b';

function guardFor(
  role: OrganizationRole | null,
  permission: OrganizationPermission,
  membershipOrgId = organizationId,
  customPermissions: string[] = [],
) {
  const prisma = {
    membership: {
      findUnique: async ({
        where,
      }: {
        where: { organizationId_userId: { organizationId: string; userId: string } };
      }) => {
        if (!role || where.organizationId_userId.organizationId !== membershipOrgId) return null;
        return {
          id: 'membership-1',
          organizationId: membershipOrgId,
          role,
          organization: { deletedAt: null },
          customRole: customPermissions.length ? { permissions: customPermissions } : null,
        };
      },
    },
  };
  const reflector = { getAllAndOverride: () => permission };
  const guard = new OrganizationGuard(prisma as never, reflector as never);
  const request = { params: { organizationId }, user: { id: userId } };
  const context = {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => request }),
  };
  return { guard, context };
}

describe('six-role organization authorization matrix', () => {
  it('defines a distinct policy for every approved role', () => {
    expect(Object.keys(ROLE_PERMISSIONS).sort()).toEqual([
      'ADMIN',
      'AGENT',
      'CUSTOMER',
      'OWNER',
      'SUPERVISOR',
      'VIEWER',
    ]);
    expect(ROLE_PERMISSIONS.OWNER).toContain('ownership.transfer');
    expect(ROLE_PERMISSIONS.ADMIN).not.toContain('ownership.transfer');
    expect(ROLE_PERMISSIONS.SUPERVISOR).toContain('support.assign');
    expect(ROLE_PERMISSIONS.SUPERVISOR).not.toContain('members.manage');
    expect(ROLE_PERMISSIONS.AGENT).not.toContain('support.assign');
    expect(ROLE_PERMISSIONS.VIEWER).toContain('members.read');
    expect(ROLE_PERMISSIONS.VIEWER).not.toContain('support.update');
    expect(ROLE_PERMISSIONS.CUSTOMER).toContain('customer.self');
    expect(ROLE_PERMISSIONS.CUSTOMER).toContain('notifications.manage');
    expect(ROLE_PERMISSIONS.OWNER).toContain('teams.manage');
    expect(ROLE_PERMISSIONS.ADMIN).toContain('teams.manage');
    expect(ROLE_PERMISSIONS.SUPERVISOR).toContain('teams.read');
    expect(ROLE_PERMISSIONS.AGENT).toContain('teams.read');
    expect(ROLE_PERMISSIONS.VIEWER).toContain('teams.read');
    expect(ROLE_PERMISSIONS.CUSTOMER).not.toContain('teams.read');
    expect(ROLE_PERMISSIONS.OWNER).toContain('knowledge.manage');
    expect(ROLE_PERMISSIONS.ADMIN).toContain('knowledge.manage');
    expect(ROLE_PERMISSIONS.OWNER).toContain('automation.manage');
    expect(ROLE_PERMISSIONS.ADMIN).toContain('automation.manage');
    expect(ROLE_PERMISSIONS.SUPERVISOR).toContain('automation.read');
    expect(ROLE_PERMISSIONS.AGENT).toContain('automation.read');
    expect(ROLE_PERMISSIONS.VIEWER).not.toContain('automation.read');
    expect(ROLE_PERMISSIONS.CUSTOMER).not.toContain('automation.read');
    expect(ROLE_PERMISSIONS.OWNER).toContain('sla.manage');
    expect(ROLE_PERMISSIONS.ADMIN).toContain('sla.manage');
    expect(ROLE_PERMISSIONS.SUPERVISOR).toContain('sla.read');
    expect(ROLE_PERMISSIONS.SUPERVISOR).not.toContain('sla.manage');
    expect(ROLE_PERMISSIONS.AGENT).toContain('sla.read');
    expect(ROLE_PERMISSIONS.VIEWER).not.toContain('sla.read');
    expect(ROLE_PERMISSIONS.CUSTOMER).not.toContain('sla.read');
    expect(ROLE_PERMISSIONS.SUPERVISOR).toContain('knowledge.read');
    expect(ROLE_PERMISSIONS.AGENT).toContain('knowledge.read');
    expect(ROLE_PERMISSIONS.VIEWER).toContain('knowledge.read');
    expect(ROLE_PERMISSIONS.SUPERVISOR).not.toContain('knowledge.manage');
    expect(ROLE_PERMISSIONS.AGENT).not.toContain('knowledge.manage');
    expect(ROLE_PERMISSIONS.VIEWER).not.toContain('knowledge.manage');
    expect(ROLE_PERMISSIONS.CUSTOMER).not.toContain('knowledge.read');
    expect(ROLE_PERMISSIONS.OWNER).toContain('billing.read');
    expect(ROLE_PERMISSIONS.ADMIN).toContain('billing.read');
    expect(ROLE_PERMISSIONS.SUPERVISOR).not.toContain('billing.read');
    expect(ROLE_PERMISSIONS.AGENT).not.toContain('billing.read');
    expect(ROLE_PERMISSIONS.VIEWER).not.toContain('billing.read');
    expect(ROLE_PERMISSIONS.CUSTOMER).not.toContain('billing.read');
    expect(ROLE_PERMISSIONS.OWNER).toContain('channels.read');
    expect(ROLE_PERMISSIONS.ADMIN).toContain('channels.read');
    expect(ROLE_PERMISSIONS.SUPERVISOR).not.toContain('channels.read');
    expect(ROLE_PERMISSIONS.AGENT).not.toContain('channels.read');
    expect(ROLE_PERMISSIONS.VIEWER).not.toContain('channels.read');
    expect(ROLE_PERMISSIONS.CUSTOMER).not.toContain('channels.read');
    expect(ROLE_PERMISSIONS.OWNER).toContain('api-keys.manage');
    expect(ROLE_PERMISSIONS.ADMIN).toContain('api-keys.manage');
    expect(ROLE_PERMISSIONS.SUPERVISOR).not.toContain('api-keys.manage');
    expect(ROLE_PERMISSIONS.AGENT).not.toContain('api-keys.manage');
    expect(ROLE_PERMISSIONS.VIEWER).not.toContain('api-keys.manage');
    expect(ROLE_PERMISSIONS.CUSTOMER).not.toContain('api-keys.manage');
    expect(ROLE_PERMISSIONS.OWNER).toContain('webhooks.manage');
    expect(ROLE_PERMISSIONS.ADMIN).toContain('webhooks.manage');
    expect(ROLE_PERMISSIONS.SUPERVISOR).not.toContain('webhooks.manage');
    expect(ROLE_PERMISSIONS.AGENT).not.toContain('webhooks.manage');
    expect(ROLE_PERMISSIONS.VIEWER).not.toContain('webhooks.manage');
    expect(ROLE_PERMISSIONS.CUSTOMER).not.toContain('webhooks.manage');
    expect(ROLE_PERMISSIONS.OWNER).toContain('customers.delete');
    expect(ROLE_PERMISSIONS.OWNER).toContain('support.tags.manage');
    expect(ROLE_PERMISSIONS.ADMIN).toContain('support.tags.manage');
    expect(ROLE_PERMISSIONS.SUPERVISOR).not.toContain('support.tags.manage');
    expect(ROLE_PERMISSIONS.ADMIN).toContain('customers.update');
    expect(ROLE_PERMISSIONS.VIEWER).toContain('customers.read');
    expect(ROLE_PERMISSIONS.VIEWER).not.toContain('customers.update');
    expect(ROLE_PERMISSIONS.SUPERVISOR).not.toContain('customers.read');
    expect(ROLE_PERMISSIONS.AGENT).not.toContain('customers.read');
    expect(ROLE_PERMISSIONS.CUSTOMER).not.toContain('customers.read');
  });

  it.each([
    [OrganizationRole.OWNER, 'ownership.transfer', true],
    [OrganizationRole.ADMIN, 'ownership.transfer', false],
    [OrganizationRole.ADMIN, 'invitations.create', true],
    [OrganizationRole.SUPERVISOR, 'invitations.create', false],
    [OrganizationRole.AGENT, 'support.assign', false],
    [OrganizationRole.VIEWER, 'members.read', true],
    [OrganizationRole.VIEWER, 'members.manage', false],
    [OrganizationRole.CUSTOMER, 'customer.self', true],
    [OrganizationRole.CUSTOMER, 'organization.read', false],
    [OrganizationRole.OWNER, 'customers.delete', true],
    [OrganizationRole.ADMIN, 'customers.create', true],
    [OrganizationRole.VIEWER, 'customers.read', true],
    [OrganizationRole.VIEWER, 'customers.update', false],
    [OrganizationRole.SUPERVISOR, 'customers.read', false],
    [OrganizationRole.AGENT, 'customers.read', false],
    [OrganizationRole.CUSTOMER, 'customers.read', false],
  ] as const)('enforces %s permission %s', async (role, permission, allowed) => {
    const { guard, context } = guardFor(role, permission);
    if (allowed) await expect(guard.canActivate(context as never)).resolves.toBe(true);
    else
      await expect(guard.canActivate(context as never)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('denies an organization ID outside the current membership without disclosing it', async () => {
    const { guard, context } = guardFor(
      OrganizationRole.OWNER,
      'organization.read',
      '886f360b-c83e-4444-8523-49f91ae20686',
    );
    await expect(guard.canActivate(context as never)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('denies malformed organization IDs before querying tenant data', async () => {
    const { guard, context } = guardFor(OrganizationRole.OWNER, 'organization.read');
    (
      context.switchToHttp().getRequest() as { params: { organizationId: string } }
    ).params.organizationId = 'not-a-uuid';
    await expect(guard.canActivate(context as never)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('adds Owner-managed custom grants to a built-in role without changing the six-role matrix', async () => {
    const { guard, context } = guardFor(OrganizationRole.AGENT, 'support.assign', organizationId, [
      'support.assign',
    ]);
    await expect(guard.canActivate(context as never)).resolves.toBe(true);
    expect(Object.keys(ROLE_PERMISSIONS)).toHaveLength(6);
  });

  it('still intersects custom grants with API-key scopes', async () => {
    const { guard, context } = guardFor(OrganizationRole.AGENT, 'support.assign', organizationId, [
      'support.assign',
    ]);
    const request = context.switchToHttp().getRequest() as {
      apiKey: { id: string; organizationId: string; scopes: string[] };
    };
    request.apiKey = { id: 'key-a', organizationId, scopes: ['support.read'] };
    await expect(guard.canActivate(context as never)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('ignores malformed persisted custom permission strings', async () => {
    const { guard, context } = guardFor(OrganizationRole.AGENT, 'members.manage', organizationId, [
      'root.access',
    ]);
    await expect(guard.canActivate(context as never)).rejects.toBeInstanceOf(ForbiddenException);
  });
});
