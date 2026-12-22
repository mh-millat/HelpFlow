CREATE TYPE "BillingSubscriptionStatus" AS ENUM ('INCOMPLETE', 'TRIALING', 'ACTIVE', 'PAST_DUE', 'CANCELED', 'UNCONFIGURED');

CREATE TABLE "billing_plans" (
  "id" UUID NOT NULL,
  "code" VARCHAR(80) NOT NULL,
  "display_name" VARCHAR(120) NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "entitlements" JSONB NOT NULL DEFAULT '{}',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "billing_plans_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "billing_plans_code_key" ON "billing_plans"("code");

CREATE TABLE "billing_subscriptions" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "plan_id" UUID,
  "status" "BillingSubscriptionStatus" NOT NULL DEFAULT 'UNCONFIGURED',
  "provider" VARCHAR(80),
  "provider_customer_ref" VARCHAR(200),
  "provider_subscription_ref" VARCHAR(200),
  "period_start" TIMESTAMPTZ(3),
  "period_end" TIMESTAMPTZ(3),
  "cancel_at_period_end" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "billing_subscriptions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "billing_subscriptions_organization_id_key" ON "billing_subscriptions"("organization_id");
CREATE UNIQUE INDEX "billing_subscriptions_provider_provider_subscription_ref_key" ON "billing_subscriptions"("provider", "provider_subscription_ref");
CREATE INDEX "billing_subscriptions_status_period_end_idx" ON "billing_subscriptions"("status", "period_end");
ALTER TABLE "billing_subscriptions" ADD CONSTRAINT "billing_subscriptions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "billing_subscriptions" ADD CONSTRAINT "billing_subscriptions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "billing_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "billing_usage" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "metric" VARCHAR(80) NOT NULL,
  "event_key" VARCHAR(200) NOT NULL,
  "quantity" BIGINT NOT NULL DEFAULT 1,
  "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "metadata" JSONB NOT NULL DEFAULT '{}',
  CONSTRAINT "billing_usage_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "billing_usage_quantity_check" CHECK ("quantity" >= 0)
);
CREATE UNIQUE INDEX "billing_usage_organization_id_metric_event_key_key" ON "billing_usage"("organization_id", "metric", "event_key");
CREATE INDEX "billing_usage_organization_id_metric_occurred_at_idx" ON "billing_usage"("organization_id", "metric", "occurred_at");
ALTER TABLE "billing_usage" ADD CONSTRAINT "billing_usage_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "billing_provider_events" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "provider" VARCHAR(80) NOT NULL,
  "provider_event_id" VARCHAR(200) NOT NULL,
  "event_type" VARCHAR(120) NOT NULL,
  "occurred_at" TIMESTAMPTZ(3) NOT NULL,
  "processed_at" TIMESTAMPTZ(3),
  "payload_digest" CHAR(64) NOT NULL,
  CONSTRAINT "billing_provider_events_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "billing_provider_events_provider_provider_event_id_key" ON "billing_provider_events"("provider", "provider_event_id");
CREATE INDEX "billing_provider_events_organization_id_occurred_at_idx" ON "billing_provider_events"("organization_id", "occurred_at");
ALTER TABLE "billing_provider_events" ADD CONSTRAINT "billing_provider_events_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "billing_history" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "event_type" VARCHAR(120) NOT NULL,
  "reference" VARCHAR(200),
  "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "metadata" JSONB NOT NULL DEFAULT '{}',
  CONSTRAINT "billing_history_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "billing_history_organization_id_occurred_at_idx" ON "billing_history"("organization_id", "occurred_at");
ALTER TABLE "billing_history" ADD CONSTRAINT "billing_history_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
