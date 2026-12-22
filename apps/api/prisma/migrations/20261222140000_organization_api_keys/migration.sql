CREATE TABLE "organization_api_keys" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "created_by_user_id" UUID NOT NULL,
  "rotated_from_id" UUID,
  "name" VARCHAR(120) NOT NULL,
  "prefix" VARCHAR(20) NOT NULL,
  "token_hash" CHAR(64) NOT NULL,
  "scopes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  "last_used_at" TIMESTAMPTZ(3),
  "revoked_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "organization_api_keys_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "organization_api_keys_organization_id_id_key" ON "organization_api_keys"("organization_id", "id");
CREATE UNIQUE INDEX "organization_api_keys_token_hash_key" ON "organization_api_keys"("token_hash");
CREATE INDEX "organization_api_keys_organization_id_revoked_at_expires_at_idx" ON "organization_api_keys"("organization_id", "revoked_at", "expires_at");
ALTER TABLE "organization_api_keys" ADD CONSTRAINT "organization_api_keys_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "organization_api_keys" ADD CONSTRAINT "organization_api_keys_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "organization_api_keys" ADD CONSTRAINT "organization_api_keys_organization_id_rotated_from_id_fkey" FOREIGN KEY ("organization_id", "rotated_from_id") REFERENCES "organization_api_keys"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
