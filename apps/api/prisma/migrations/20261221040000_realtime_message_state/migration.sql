ALTER TABLE "ticket_replies"
  ADD COLUMN "client_message_id" UUID,
  ADD COLUMN "delivered_at" TIMESTAMPTZ(3),
  ADD COLUMN "read_at" TIMESTAMPTZ(3);

CREATE UNIQUE INDEX "ticket_replies_org_ticket_author_client_message_id_key"
  ON "ticket_replies"("organization_id", "ticket_id", "author_user_id", "client_message_id");

CREATE INDEX "ticket_replies_org_ticket_created_at_id_idx"
  ON "ticket_replies"("organization_id", "ticket_id", "created_at", "id");
