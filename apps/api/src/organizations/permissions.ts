import { SetMetadata } from '@nestjs/common';
import { OrganizationRole } from '../generated/prisma/enums';

export type OrganizationPermission =
  | 'organization.read'
  | 'organization.update'
  | 'members.read'
  | 'members.manage'
  | 'invitations.create'
  | 'invitations.revoke'
  | 'ownership.transfer'
  | 'support.read'
  | 'support.create'
  | 'support.update'
  | 'support.assign'
  | 'support.resolve'
  | 'support.export'
  | 'support.tags.manage'
  | 'customers.delete'
  | 'customers.read'
  | 'customers.create'
  | 'customers.update'
  | 'customer.self'
  | 'knowledge.read'
  | 'knowledge.manage'
  | 'ai.use'
  | 'ai.manage'
  | 'automation.read'
  | 'automation.manage'
  | 'sla.read'
  | 'sla.manage'
  | 'teams.read'
  | 'teams.manage'
  | 'notifications.read'
  | 'notifications.manage'
  | 'analytics.read'
  | 'billing.read'
  | 'channels.read'
  | 'api-keys.manage'
  | 'webhooks.manage'
  | 'audit.read';

export const ORGANIZATION_PERMISSIONS: readonly OrganizationPermission[] = [
  'organization.read',
  'organization.update',
  'members.read',
  'members.manage',
  'invitations.create',
  'invitations.revoke',
  'ownership.transfer',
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
  'customer.self',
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
  'api-keys.manage',
  'webhooks.manage',
  'audit.read',
];

export function isOrganizationPermission(value: string): value is OrganizationPermission {
  return (ORGANIZATION_PERMISSIONS as readonly string[]).includes(value);
}

export const ROLE_PERMISSIONS: Readonly<
  Record<OrganizationRole, readonly OrganizationPermission[]>
> = {
  [OrganizationRole.OWNER]: [
    'organization.read',
    'organization.update',
    'members.read',
    'members.manage',
    'invitations.create',
    'invitations.revoke',
    'ownership.transfer',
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
    'api-keys.manage',
    'webhooks.manage',
    'audit.read',
  ],
  [OrganizationRole.ADMIN]: [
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
    'api-keys.manage',
    'webhooks.manage',
    'audit.read',
  ],
  [OrganizationRole.SUPERVISOR]: [
    'organization.read',
    'members.read',
    'support.read',
    'support.create',
    'support.update',
    'support.assign',
    'support.resolve',
    'knowledge.read',
    'ai.use',
    'automation.read',
    'sla.read',
    'teams.read',
    'notifications.read',
    'notifications.manage',
    'analytics.read',
  ],
  [OrganizationRole.AGENT]: [
    'organization.read',
    'support.read',
    'support.create',
    'support.update',
    'support.resolve',
    'knowledge.read',
    'ai.use',
    'automation.read',
    'sla.read',
    'teams.read',
    'notifications.read',
    'notifications.manage',
  ],
  [OrganizationRole.VIEWER]: [
    'organization.read',
    'members.read',
    'teams.read',
    'notifications.read',
    'notifications.manage',
    'analytics.read',
    'support.read',
    'customers.read',
    'knowledge.read',
  ],
  [OrganizationRole.CUSTOMER]: ['customer.self', 'notifications.read', 'notifications.manage'],
};

export const PERMISSION_KEY = 'helpflow:organization-permission';
export const RequirePermission = (permission: OrganizationPermission) =>
  SetMetadata(PERMISSION_KEY, permission);
