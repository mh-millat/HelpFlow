ALTER TABLE "organizations"
ADD COLUMN "brand_color" CHAR(7);

CREATE TABLE "organization_domains" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "domain" VARCHAR(253) NOT NULL,
  "verification_hash" CHAR(64) NOT NULL,
  "verified_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "organization_domains_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "organization_domains_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "organization_domains_domain_key" ON "organization_domains"("domain");
CREATE UNIQUE INDEX "organization_domains_organization_id_id_key" ON "organization_domains"("organization_id", "id");
CREATE INDEX "organization_domains_organization_id_verified_at_idx" ON "organization_domains"("organization_id", "verified_at");

ALTER TABLE "organization_domains" ADD CONSTRAINT "organization_domains_verification_hash_check"
CHECK ("verification_hash" ~ '^[0-9a-f]{64}$');
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_brand_color_check"
CHECK ("brand_color" IS NULL OR "brand_color" ~ '^#[0-9A-Fa-f]{6}$');

CREATE TABLE "organization_oidc_configs" (
  "organization_id" UUID NOT NULL,
  "issuer" VARCHAR(512) NOT NULL,
  "client_id" VARCHAR(255) NOT NULL,
  "secret_cipher" VARCHAR(512) NOT NULL,
  "secret_nonce" VARCHAR(32) NOT NULL,
  "secret_tag" VARCHAR(32) NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT FALSE,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "organization_oidc_configs_pkey" PRIMARY KEY ("organization_id"),
  CONSTRAINT "organization_oidc_configs_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "organization_oidc_configs_issuer_check" CHECK ("issuer" ~ '^https://')
);

CREATE TABLE "oidc_login_transactions" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "state_hash" CHAR(64) NOT NULL,
  "browser_binding_hash" CHAR(64) NOT NULL,
  "nonce_hash" CHAR(64) NOT NULL,
  "verifier_cipher" VARCHAR(256) NOT NULL,
  "verifier_nonce" VARCHAR(32) NOT NULL,
  "verifier_tag" VARCHAR(32) NOT NULL,
  "redirect_uri" VARCHAR(512) NOT NULL,
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  "consumed_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "oidc_login_transactions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "oidc_login_transactions_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "oidc_login_transactions_state_hash_key" ON "oidc_login_transactions"("state_hash");
CREATE INDEX "oidc_login_transactions_organization_id_consumed_at_expires_at_idx"
  ON "oidc_login_transactions"("organization_id", "consumed_at", "expires_at");

CREATE TABLE "organization_oidc_identities" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "issuer" VARCHAR(512) NOT NULL,
  "subject" VARCHAR(255) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "organization_oidc_identities_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "organization_oidc_identities_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "organization_oidc_identities_organization_id_user_id_fkey"
    FOREIGN KEY ("organization_id", "user_id") REFERENCES "memberships"("organization_id", "user_id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "organization_oidc_identities_organization_id_issuer_subject_key"
  ON "organization_oidc_identities"("organization_id", "issuer", "subject");
CREATE UNIQUE INDEX "organization_oidc_identities_organization_id_user_id_issuer_key"
  ON "organization_oidc_identities"("organization_id", "user_id", "issuer");
CREATE INDEX "organization_oidc_identities_user_id_issuer_idx"
  ON "organization_oidc_identities"("user_id", "issuer");

CREATE TYPE "OrganizationDeletionStatus" AS ENUM ('SCHEDULED', 'CANCELLED', 'SOFT_DELETED', 'RESTORED');

ALTER TABLE "organizations" ADD COLUMN "deleted_at" TIMESTAMPTZ(3);

CREATE TABLE "organization_deletion_policies" (
  "organization_id" UUID NOT NULL,
  "grace_period_days" INTEGER,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "organization_deletion_policies_pkey" PRIMARY KEY ("organization_id"),
  CONSTRAINT "organization_deletion_policies_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "organization_deletion_policies_grace_period_days_check"
    CHECK ("grace_period_days" IS NULL OR "grace_period_days" BETWEEN 1 AND 3650)
);

CREATE TABLE "organization_data_exports" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "created_by_user_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "organization_data_exports_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "organization_data_exports_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "organization_data_exports_organization_id_id_key"
  ON "organization_data_exports"("organization_id", "id");
CREATE INDEX "organization_data_exports_organization_id_expires_at_idx"
  ON "organization_data_exports"("organization_id", "expires_at");

CREATE TABLE "organization_deletion_requests" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "export_id" UUID NOT NULL,
  "requested_by_user_id" UUID NOT NULL,
  "status" "OrganizationDeletionStatus" NOT NULL DEFAULT 'SCHEDULED',
  "requested_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "scheduled_at" TIMESTAMPTZ(3) NOT NULL,
  "soft_deleted_at" TIMESTAMPTZ(3),
  "cancelled_at" TIMESTAMPTZ(3),
  "restored_at" TIMESTAMPTZ(3),
  "attempt_count" INTEGER NOT NULL DEFAULT 0,
  "last_error_code" VARCHAR(80),
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "organization_deletion_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "organization_deletion_requests_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "organization_deletion_requests_organization_id_export_id_fkey"
    FOREIGN KEY ("organization_id", "export_id") REFERENCES "organization_data_exports"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "organization_deletion_requests_attempt_count_check" CHECK ("attempt_count" >= 0)
);
CREATE UNIQUE INDEX "organization_deletion_requests_organization_id_key"
  ON "organization_deletion_requests"("organization_id");
CREATE INDEX "organization_deletion_requests_status_scheduled_at_idx"
  ON "organization_deletion_requests"("status", "scheduled_at");

CREATE TYPE "CoBrowsingConsentStatus" AS ENUM ('REQUESTED', 'CONSENTED', 'WITHDRAWN', 'CLOSED', 'EXPIRED');

CREATE TABLE "co_browsing_consents" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "ticket_id" UUID NOT NULL,
  "customer_id" UUID NOT NULL,
  "requested_by_user_id" UUID NOT NULL,
  "status" "CoBrowsingConsentStatus" NOT NULL DEFAULT 'REQUESTED',
  "requested_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  "consented_at" TIMESTAMPTZ(3),
  "withdrawn_at" TIMESTAMPTZ(3),
  "closed_at" TIMESTAMPTZ(3),
  CONSTRAINT "co_browsing_consents_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "co_browsing_consents_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "co_browsing_consents_organization_id_ticket_id_fkey"
    FOREIGN KEY ("organization_id", "ticket_id") REFERENCES "tickets"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "co_browsing_consents_organization_id_customer_id_fkey"
    FOREIGN KEY ("organization_id", "customer_id") REFERENCES "customers"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "co_browsing_consents_requested_by_user_id_fkey"
    FOREIGN KEY ("requested_by_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "co_browsing_consents_organization_id_ticket_id_requested_at_idx"
  ON "co_browsing_consents"("organization_id", "ticket_id", "requested_at");
CREATE INDEX "co_browsing_consents_organization_id_status_expires_at_idx"
  ON "co_browsing_consents"("organization_id", "status", "expires_at");
CREATE UNIQUE INDEX "co_browsing_consents_one_pending_per_ticket_key"
  ON "co_browsing_consents"("organization_id", "ticket_id")
  WHERE "status" IN ('REQUESTED', 'CONSENTED');

CREATE TYPE "AiReviewFeature" AS ENUM (
  'SENTIMENT', 'INTENT', 'CLASSIFICATION', 'TRANSLATION',
  'KNOWLEDGE_GAP', 'ARTICLE_DRAFT', 'SIMILAR_TICKETS', 'REPORT_INSIGHT'
);
CREATE TYPE "AiReviewStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED');

CREATE TABLE "ai_review_suggestions" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "source_ticket_id" UUID,
  "created_by_user_id" UUID NOT NULL,
  "reviewed_by_user_id" UUID,
  "feature" "AiReviewFeature" NOT NULL,
  "input_digest" CHAR(64) NOT NULL,
  "suggestion" JSONB NOT NULL,
  "status" "AiReviewStatus" NOT NULL DEFAULT 'PENDING',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewed_at" TIMESTAMPTZ(3),
  CONSTRAINT "ai_review_suggestions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ai_review_suggestions_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ai_review_suggestions_organization_id_source_ticket_id_fkey"
    FOREIGN KEY ("organization_id", "source_ticket_id") REFERENCES "tickets"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ai_review_suggestions_created_by_user_id_fkey"
    FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ai_review_suggestions_reviewed_by_user_id_fkey"
    FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "ai_review_suggestions_input_digest_check" CHECK ("input_digest" ~ '^[0-9a-f]{64}$')
);
CREATE UNIQUE INDEX "ai_review_suggestions_organization_id_feature_input_digest_key"
  ON "ai_review_suggestions"("organization_id", "feature", "input_digest");
CREATE INDEX "ai_review_suggestions_organization_id_status_created_at_idx"
  ON "ai_review_suggestions"("organization_id", "status", "created_at");

CREATE TYPE "TicketAttachmentStatus" AS ENUM ('QUARANTINED', 'CLEAN', 'REJECTED');
CREATE UNIQUE INDEX "ticket_replies_organization_id_id_key"
  ON "ticket_replies"("organization_id", "id");
CREATE UNIQUE INDEX "ticket_replies_organization_id_ticket_id_id_key"
  ON "ticket_replies"("organization_id", "ticket_id", "id");

CREATE TABLE "ticket_attachments" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "ticket_id" UUID NOT NULL,
  "reply_id" UUID NOT NULL,
  "uploaded_by_id" UUID NOT NULL,
  "file_name" VARCHAR(255) NOT NULL,
  "media_type" VARCHAR(100) NOT NULL,
  "storage_key" VARCHAR(512) NOT NULL,
  "byte_size" INTEGER NOT NULL,
  "sha256" CHAR(64) NOT NULL,
  "status" "TicketAttachmentStatus" NOT NULL DEFAULT 'QUARANTINED',
  "scanner" VARCHAR(80),
  "scanned_at" TIMESTAMPTZ(3),
  "failure_code" VARCHAR(80),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ticket_attachments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ticket_attachments_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ticket_attachments_organization_id_ticket_id_fkey"
    FOREIGN KEY ("organization_id", "ticket_id") REFERENCES "tickets"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ticket_attachments_organization_id_ticket_id_reply_id_fkey"
    FOREIGN KEY ("organization_id", "ticket_id", "reply_id") REFERENCES "ticket_replies"("organization_id", "ticket_id", "id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ticket_attachments_uploaded_by_id_fkey"
    FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ticket_attachments_byte_size_check" CHECK ("byte_size" BETWEEN 1 AND 10485760),
  CONSTRAINT "ticket_attachments_sha256_check" CHECK ("sha256" ~ '^[0-9a-f]{64}$')
);
CREATE UNIQUE INDEX "ticket_attachments_organization_id_id_key"
  ON "ticket_attachments"("organization_id", "id");
CREATE INDEX "ticket_attachments_organization_id_ticket_id_reply_id_status_created_at_idx"
  ON "ticket_attachments"("organization_id", "ticket_id", "reply_id", "status", "created_at");

CREATE TABLE "saved_inbox_views" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "name" VARCHAR(80) NOT NULL,
  "filters" JSONB NOT NULL,
  "created_by_user_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "saved_inbox_views_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "saved_inbox_views_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "saved_inbox_views_organization_id_created_by_user_id_fkey"
    FOREIGN KEY ("organization_id", "created_by_user_id") REFERENCES "memberships"("organization_id", "user_id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "saved_inbox_views_organization_id_id_key"
  ON "saved_inbox_views"("organization_id", "id");
CREATE UNIQUE INDEX "saved_inbox_views_organization_id_name_key"
  ON "saved_inbox_views"("organization_id", "name");
CREATE INDEX "saved_inbox_views_organization_id_created_at_idx"
  ON "saved_inbox_views"("organization_id", "created_at");


ALTER TABLE "organization_sla_settings"
  ADD COLUMN "routing_strategy" VARCHAR(20) NOT NULL DEFAULT 'LEAST_ACTIVE';
ALTER TABLE "organization_sla_settings"
  ADD COLUMN "routing_policy" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "organization_sla_settings"
  ADD CONSTRAINT "organization_sla_settings_routing_strategy_check"
  CHECK ("routing_strategy" IN ('LEAST_ACTIVE', 'ROUND_ROBIN'));

CREATE TABLE "ticket_satisfactions" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "ticket_id" UUID NOT NULL,
  "customer_id" UUID NOT NULL,
  "score" INTEGER NOT NULL,
  "comment" VARCHAR(500),
  "submitted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ticket_satisfactions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ticket_satisfactions_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ticket_satisfactions_organization_id_ticket_id_fkey"
    FOREIGN KEY ("organization_id", "ticket_id") REFERENCES "tickets"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ticket_satisfactions_organization_id_customer_id_fkey"
    FOREIGN KEY ("organization_id", "customer_id") REFERENCES "customers"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ticket_satisfactions_score_check" CHECK ("score" BETWEEN 1 AND 5)
);
CREATE UNIQUE INDEX "ticket_satisfactions_organization_id_ticket_id_key"
  ON "ticket_satisfactions"("organization_id", "ticket_id");
CREATE INDEX "ticket_satisfactions_organization_id_submitted_at_score_idx"
  ON "ticket_satisfactions"("organization_id", "submitted_at", "score");
