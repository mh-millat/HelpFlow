CREATE TYPE "MfaChallengePurpose" AS ENUM ('LOGIN', 'REQUIRED_ENROLLMENT');

CREATE TABLE "mfa_factors" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "encrypted_secret" VARCHAR(512) NOT NULL,
  "enabled_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "mfa_factors_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "mfa_factors_user_id_key" ON "mfa_factors"("user_id");
ALTER TABLE "mfa_factors" ADD CONSTRAINT "mfa_factors_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "mfa_recovery_codes" (
  "id" UUID NOT NULL,
  "factor_id" UUID NOT NULL,
  "code_hash" CHAR(64) NOT NULL,
  "consumed_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "mfa_recovery_codes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "mfa_recovery_codes_factor_id_code_hash_key"
  ON "mfa_recovery_codes"("factor_id", "code_hash");
CREATE INDEX "mfa_recovery_codes_factor_id_consumed_at_idx"
  ON "mfa_recovery_codes"("factor_id", "consumed_at");
ALTER TABLE "mfa_recovery_codes" ADD CONSTRAINT "mfa_recovery_codes_factor_id_fkey"
  FOREIGN KEY ("factor_id") REFERENCES "mfa_factors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "mfa_challenges" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "token_hash" CHAR(64) NOT NULL,
  "purpose" "MfaChallengePurpose" NOT NULL,
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  "consumed_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "mfa_challenges_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "mfa_challenges_token_hash_key" ON "mfa_challenges"("token_hash");
CREATE INDEX "mfa_challenges_user_id_consumed_at_expires_at_idx"
  ON "mfa_challenges"("user_id", "consumed_at", "expires_at");
ALTER TABLE "mfa_challenges" ADD CONSTRAINT "mfa_challenges_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "organization_mfa_policies" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "enforced_after" TIMESTAMPTZ(3),
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "organization_mfa_policies_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "organization_mfa_policies_organization_id_key"
  ON "organization_mfa_policies"("organization_id");
ALTER TABLE "organization_mfa_policies" ADD CONSTRAINT "organization_mfa_policies_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
