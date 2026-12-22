CREATE TYPE "TicketSlaStatus" AS ENUM ('ON_TRACK', 'WARNING', 'BREACHED', 'PAUSED', 'COMPLETE');
ALTER TABLE "tickets" ADD COLUMN "language" VARCHAR(16);

CREATE TABLE "organization_sla_settings" (
  "organization_id" UUID NOT NULL,
  "timezone" VARCHAR(64) NOT NULL DEFAULT 'UTC',
  "weekly_schedule" JSONB NOT NULL DEFAULT '{}',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "organization_sla_settings_pkey" PRIMARY KEY ("organization_id"),
  CONSTRAINT "organization_sla_settings_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "sla_policies" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "first_response_minutes" INTEGER NOT NULL,
  "resolution_minutes" INTEGER NOT NULL,
  "warning_minutes" INTEGER NOT NULL DEFAULT 30,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "sla_policies_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "sla_policies_targets_check" CHECK ("first_response_minutes" > 0 AND "resolution_minutes" > 0 AND "warning_minutes" >= 0)
);
CREATE UNIQUE INDEX "sla_policies_organization_id_id_key" ON "sla_policies"("organization_id", "id");
CREATE UNIQUE INDEX "sla_policies_organization_id_name_key" ON "sla_policies"("organization_id", "name");
CREATE INDEX "sla_policies_organization_id_enabled_updated_at_idx" ON "sla_policies"("organization_id", "enabled", "updated_at");
ALTER TABLE "sla_policies" ADD CONSTRAINT "sla_policies_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ticket_slas" (
  "organization_id" UUID NOT NULL,
  "ticket_id" UUID NOT NULL,
  "policy_id" UUID NOT NULL,
  "first_response_due_at" TIMESTAMPTZ(3) NOT NULL,
  "resolution_due_at" TIMESTAMPTZ(3) NOT NULL,
  "first_responded_at" TIMESTAMPTZ(3),
  "resolved_at" TIMESTAMPTZ(3),
  "status" "TicketSlaStatus" NOT NULL DEFAULT 'ON_TRACK',
  "warning_at" TIMESTAMPTZ(3),
  "escalated_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "ticket_slas_pkey" PRIMARY KEY ("organization_id", "ticket_id"),
  CONSTRAINT "ticket_slas_due_order_check" CHECK ("resolution_due_at" >= "first_response_due_at")
);
CREATE INDEX "ticket_slas_organization_id_status_first_response_due_at_idx" ON "ticket_slas"("organization_id", "status", "first_response_due_at");
CREATE INDEX "ticket_slas_organization_id_status_resolution_due_at_idx" ON "ticket_slas"("organization_id", "status", "resolution_due_at");
ALTER TABLE "ticket_slas" ADD CONSTRAINT "ticket_slas_organization_id_ticket_id_fkey" FOREIGN KEY ("organization_id", "ticket_id") REFERENCES "tickets"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ticket_slas" ADD CONSTRAINT "ticket_slas_organization_id_policy_id_fkey" FOREIGN KEY ("organization_id", "policy_id") REFERENCES "sla_policies"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ticket_slas" ADD CONSTRAINT "ticket_slas_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "assignment_history" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "ticket_id" UUID NOT NULL,
  "user_id" UUID,
  "reason" VARCHAR(80) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "assignment_history_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "assignment_history_organization_id_ticket_id_created_at_idx" ON "assignment_history"("organization_id", "ticket_id", "created_at");
CREATE INDEX "assignment_history_organization_id_user_id_created_at_idx" ON "assignment_history"("organization_id", "user_id", "created_at");
ALTER TABLE "assignment_history" ADD CONSTRAINT "assignment_history_organization_id_ticket_id_fkey" FOREIGN KEY ("organization_id", "ticket_id") REFERENCES "tickets"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "assignment_history" ADD CONSTRAINT "assignment_history_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "agent_routing_profiles" (
  "organization_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "capacity" INTEGER NOT NULL DEFAULT 20,
  "skills" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "languages" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "active" BOOLEAN NOT NULL DEFAULT true,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "agent_routing_profiles_pkey" PRIMARY KEY ("organization_id", "user_id"),
  CONSTRAINT "agent_routing_profiles_capacity_check" CHECK ("capacity" > 0)
);
CREATE INDEX "agent_routing_profiles_organization_id_active_capacity_idx" ON "agent_routing_profiles"("organization_id", "active", "capacity");
ALTER TABLE "agent_routing_profiles" ADD CONSTRAINT "agent_routing_profiles_organization_id_user_id_fkey" FOREIGN KEY ("organization_id", "user_id") REFERENCES "memberships"("organization_id", "user_id") ON DELETE CASCADE ON UPDATE CASCADE;
