CREATE TABLE "custom_roles" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "name" VARCHAR(60) NOT NULL,
  "permissions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "custom_roles_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "custom_roles_permissions_check" CHECK (
    "permissions" <@ ARRAY[
      'organization.read', 'organization.update', 'members.read', 'members.manage',
      'invitations.create', 'invitations.revoke', 'ownership.transfer', 'support.read',
      'support.create', 'support.update', 'support.assign', 'support.resolve',
      'support.export', 'support.tags.manage', 'customers.delete', 'customers.read',
      'customers.create', 'customers.update', 'customer.self', 'knowledge.read',
      'knowledge.manage', 'ai.use', 'ai.manage', 'automation.read', 'automation.manage',
      'sla.read', 'sla.manage', 'teams.read', 'teams.manage', 'notifications.read',
      'notifications.manage', 'analytics.read', 'billing.read', 'channels.read',
      'api-keys.manage', 'webhooks.manage', 'audit.read'
    ]::TEXT[] AND NOT ('ownership.transfer' = ANY ("permissions"))
  )
);

CREATE UNIQUE INDEX "custom_roles_organization_id_id_key"
  ON "custom_roles"("organization_id", "id");
CREATE UNIQUE INDEX "custom_roles_organization_id_name_key"
  ON "custom_roles"("organization_id", "name");
CREATE INDEX "custom_roles_organization_id_updated_at_id_idx"
  ON "custom_roles"("organization_id", "updated_at", "id");

ALTER TABLE "custom_roles"
  ADD CONSTRAINT "custom_roles_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organizations"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "memberships" ADD COLUMN "custom_role_id" UUID;
CREATE INDEX "memberships_organization_id_custom_role_id_idx"
  ON "memberships"("organization_id", "custom_role_id");
ALTER TABLE "memberships"
  ADD CONSTRAINT "memberships_organization_id_custom_role_id_fkey"
  FOREIGN KEY ("organization_id", "custom_role_id")
  REFERENCES "custom_roles"("organization_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
