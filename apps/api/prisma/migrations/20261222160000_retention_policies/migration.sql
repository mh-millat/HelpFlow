CREATE TABLE "organization_retention_policies" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "ai_session_days" INTEGER,
  "resolved_ticket_days" INTEGER,
  "audit_event_days" INTEGER,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "organization_retention_policies_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "organization_retention_policies_days_check" CHECK (("ai_session_days" IS NULL OR "ai_session_days" > 0) AND ("resolved_ticket_days" IS NULL OR "resolved_ticket_days" > 0) AND ("audit_event_days" IS NULL OR "audit_event_days" > 0))
);
CREATE UNIQUE INDEX "organization_retention_policies_organization_id_key" ON "organization_retention_policies"("organization_id");
ALTER TABLE "organization_retention_policies" ADD CONSTRAINT "organization_retention_policies_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
