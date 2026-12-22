CREATE TABLE "customers" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "account_user_id" UUID,
    "name" VARCHAR(120) NOT NULL,
    "company" VARCHAR(160),
    "notes" VARCHAR(4000),
    "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "customer_contact_points" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "kind" VARCHAR(16) NOT NULL,
    "value" VARCHAR(320) NOT NULL,
    "normalized" VARCHAR(320) NOT NULL,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "customer_contact_points_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "customer_contact_points_kind_check" CHECK ("kind" IN ('EMAIL', 'PHONE'))
);

CREATE TABLE "customer_identity_links" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "anonymous_id" VARCHAR(160) NOT NULL,
    "linked_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "customer_identity_links_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "customer_history_events" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "event_type" VARCHAR(40) NOT NULL,
    "resource_id" UUID,
    "summary" VARCHAR(240) NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "customer_history_events_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "customers_organization_id_id_key" ON "customers"("organization_id", "id");
CREATE UNIQUE INDEX "customers_organization_id_account_user_id_key" ON "customers"("organization_id", "account_user_id");
CREATE INDEX "customers_organization_id_name_id_idx" ON "customers"("organization_id", "name", "id");
CREATE INDEX "customers_organization_id_updated_at_id_idx" ON "customers"("organization_id", "updated_at", "id");
CREATE UNIQUE INDEX "customer_contact_points_customer_id_kind_normalized_key" ON "customer_contact_points"("customer_id", "kind", "normalized");
CREATE INDEX "customer_contact_points_kind_normalized_idx" ON "customer_contact_points"("kind", "normalized");
CREATE INDEX "customer_contact_points_customer_id_is_primary_idx" ON "customer_contact_points"("customer_id", "is_primary");
CREATE UNIQUE INDEX "customer_identity_links_organization_id_anonymous_id_key" ON "customer_identity_links"("organization_id", "anonymous_id");
CREATE INDEX "customer_identity_links_organization_id_customer_id_linked_at_idx" ON "customer_identity_links"("organization_id", "customer_id", "linked_at");
CREATE INDEX "customer_history_events_organization_id_customer_id_occurred_at_id_idx" ON "customer_history_events"("organization_id", "customer_id", "occurred_at", "id");

ALTER TABLE "customers" ADD CONSTRAINT "customers_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "customers" ADD CONSTRAINT "customers_organization_id_account_user_id_fkey" FOREIGN KEY ("organization_id", "account_user_id") REFERENCES "memberships"("organization_id", "user_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "customer_contact_points" ADD CONSTRAINT "customer_contact_points_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "customer_identity_links" ADD CONSTRAINT "customer_identity_links_organization_id_customer_id_fkey" FOREIGN KEY ("organization_id", "customer_id") REFERENCES "customers"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "customer_history_events" ADD CONSTRAINT "customer_history_events_organization_id_customer_id_fkey" FOREIGN KEY ("organization_id", "customer_id") REFERENCES "customers"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;
