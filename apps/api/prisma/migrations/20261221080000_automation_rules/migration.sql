CREATE TYPE "AutomationExecutionStatus" AS ENUM ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED');

CREATE TABLE "automation_rules" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "version" INTEGER NOT NULL DEFAULT 1,
  "trigger" VARCHAR(40) NOT NULL,
  "conditions" JSONB NOT NULL DEFAULT '[]',
  "actions" JSONB NOT NULL DEFAULT '[]',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "automation_rules_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "automation_rules_version_check" CHECK ("version" > 0)
);
CREATE UNIQUE INDEX "automation_rules_organization_id_id_key" ON "automation_rules"("organization_id", "id");
CREATE UNIQUE INDEX "automation_rules_organization_id_name_key" ON "automation_rules"("organization_id", "name");
CREATE INDEX "automation_rules_organization_id_enabled_trigger_idx" ON "automation_rules"("organization_id", "enabled", "trigger");
ALTER TABLE "automation_rules" ADD CONSTRAINT "automation_rules_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "automation_rule_versions" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "rule_id" UUID NOT NULL,
  "version" INTEGER NOT NULL,
  "snapshot" JSONB NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "automation_rule_versions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "automation_rule_versions_version_check" CHECK ("version" > 0)
);
CREATE UNIQUE INDEX "automation_rule_versions_organization_id_rule_id_version_key" ON "automation_rule_versions"("organization_id", "rule_id", "version");
CREATE INDEX "automation_rule_versions_organization_id_rule_id_created_at_idx" ON "automation_rule_versions"("organization_id", "rule_id", "created_at");
ALTER TABLE "automation_rule_versions" ADD CONSTRAINT "automation_rule_versions_organization_id_rule_id_fkey" FOREIGN KEY ("organization_id", "rule_id") REFERENCES "automation_rules"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "automation_executions" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "rule_id" UUID NOT NULL,
  "event_key" VARCHAR(180) NOT NULL,
  "event_type" VARCHAR(40) NOT NULL,
  "resource_id" UUID NOT NULL,
  "status" "AutomationExecutionStatus" NOT NULL DEFAULT 'QUEUED',
  "attempt" INTEGER NOT NULL DEFAULT 0,
  "failure_reason" VARCHAR(500),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completed_at" TIMESTAMPTZ(3),
  CONSTRAINT "automation_executions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "automation_executions_attempt_check" CHECK ("attempt" >= 0)
);
CREATE UNIQUE INDEX "automation_executions_organization_id_rule_id_event_key_key" ON "automation_executions"("organization_id", "rule_id", "event_key");
CREATE INDEX "automation_executions_organization_id_status_created_at_idx" ON "automation_executions"("organization_id", "status", "created_at");
CREATE INDEX "automation_executions_organization_id_rule_id_created_at_idx" ON "automation_executions"("organization_id", "rule_id", "created_at");
ALTER TABLE "automation_executions" ADD CONSTRAINT "automation_executions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "automation_executions" ADD CONSTRAINT "automation_executions_organization_id_rule_id_fkey" FOREIGN KEY ("organization_id", "rule_id") REFERENCES "automation_rules"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;
