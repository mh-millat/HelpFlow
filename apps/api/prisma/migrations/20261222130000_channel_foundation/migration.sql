CREATE TYPE "ChannelKind" AS ENUM ('WEBSITE_CHAT', 'EMAIL', 'WHATSAPP', 'OTHER');
CREATE TYPE "ChannelConnectionStatus" AS ENUM ('DISCONNECTED', 'PENDING_APPROVAL', 'ACTIVE', 'ERROR');

CREATE TABLE "organization_channels" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "kind" "ChannelKind" NOT NULL,
  "provider" VARCHAR(80) NOT NULL,
  "display_name" VARCHAR(120) NOT NULL,
  "status" "ChannelConnectionStatus" NOT NULL DEFAULT 'DISCONNECTED',
  "secret_reference" VARCHAR(240),
  "configuration" JSONB NOT NULL DEFAULT '{}',
  "last_error_code" VARCHAR(80),
  "last_checked_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "organization_channels_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "organization_channels_organization_id_id_key" ON "organization_channels"("organization_id", "id");
CREATE UNIQUE INDEX "organization_channels_organization_id_kind_provider_key" ON "organization_channels"("organization_id", "kind", "provider");
CREATE INDEX "organization_channels_organization_id_status_kind_idx" ON "organization_channels"("organization_id", "status", "kind");
ALTER TABLE "organization_channels" ADD CONSTRAINT "organization_channels_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "channel_provider_events" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "channel_id" UUID NOT NULL,
  "provider_event_id" VARCHAR(200) NOT NULL,
  "payload_digest" CHAR(64) NOT NULL,
  "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processed_at" TIMESTAMPTZ(3),
  "failure_code" VARCHAR(80),
  CONSTRAINT "channel_provider_events_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "channel_provider_events_organization_id_channel_id_provider_event_id_key" ON "channel_provider_events"("organization_id", "channel_id", "provider_event_id");
CREATE INDEX "channel_provider_events_organization_id_received_at_idx" ON "channel_provider_events"("organization_id", "received_at");
ALTER TABLE "channel_provider_events" ADD CONSTRAINT "channel_provider_events_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "channel_provider_events" ADD CONSTRAINT "channel_provider_events_organization_id_channel_id_fkey" FOREIGN KEY ("organization_id", "channel_id") REFERENCES "organization_channels"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;
