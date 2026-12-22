CREATE TYPE "AiMessageRole" AS ENUM ('USER', 'ASSISTANT');
CREATE TYPE "KnowledgeEmbeddingStatus" AS ENUM ('PENDING', 'INDEXING', 'INDEXED', 'FAILED');

CREATE TABLE "knowledge_chunks" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "article_id" UUID NOT NULL,
  "source_file_id" UUID NOT NULL,
  "chunk_index" INTEGER NOT NULL,
  "content" TEXT NOT NULL,
  "embedding" vector(1536),
  "embedding_status" "KnowledgeEmbeddingStatus" NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "last_error" VARCHAR(500),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "knowledge_chunks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "knowledge_chunks_chunk_index_check" CHECK ("chunk_index" >= 0),
  CONSTRAINT "knowledge_chunks_attempts_check" CHECK ("attempts" >= 0)
);
CREATE UNIQUE INDEX "knowledge_source_files_organization_id_article_id_id_key" ON "knowledge_source_files"("organization_id", "article_id", "id");
CREATE UNIQUE INDEX "knowledge_chunks_organization_id_source_file_id_chunk_index_key" ON "knowledge_chunks"("organization_id", "source_file_id", "chunk_index");
CREATE INDEX "knowledge_chunks_organization_id_article_id_source_file_id_idx" ON "knowledge_chunks"("organization_id", "article_id", "source_file_id");
CREATE INDEX "knowledge_chunks_organization_id_embedding_status_idx" ON "knowledge_chunks"("organization_id", "embedding_status");
CREATE INDEX "knowledge_chunks_embedding_hnsw_idx" ON "knowledge_chunks" USING hnsw ("embedding" vector_cosine_ops) WHERE "embedding" IS NOT NULL;
ALTER TABLE "knowledge_chunks" ADD CONSTRAINT "knowledge_chunks_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "knowledge_chunks" ADD CONSTRAINT "knowledge_chunks_organization_id_article_id_fkey" FOREIGN KEY ("organization_id", "article_id") REFERENCES "knowledge_articles"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "knowledge_chunks" ADD CONSTRAINT "knowledge_chunks_organization_id_article_id_source_file_id_fkey" FOREIGN KEY ("organization_id", "article_id", "source_file_id") REFERENCES "knowledge_source_files"("organization_id", "article_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ai_assistant_configs" (
  "organization_id" UUID NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "minimum_similarity" DOUBLE PRECISION NOT NULL DEFAULT 0.35,
  "requests_per_hour" INTEGER NOT NULL DEFAULT 30,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "ai_assistant_configs_pkey" PRIMARY KEY ("organization_id"),
  CONSTRAINT "ai_assistant_configs_similarity_check" CHECK ("minimum_similarity" >= 0 AND "minimum_similarity" <= 1),
  CONSTRAINT "ai_assistant_configs_requests_check" CHECK ("requests_per_hour" > 0 AND "requests_per_hour" <= 120)
);
ALTER TABLE "ai_assistant_configs" ADD CONSTRAINT "ai_assistant_configs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ai_sessions" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "title" VARCHAR(120) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "ai_sessions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ai_sessions_organization_id_id_key" ON "ai_sessions"("organization_id", "id");
CREATE INDEX "ai_sessions_organization_id_user_id_updated_at_idx" ON "ai_sessions"("organization_id", "user_id", "updated_at");
ALTER TABLE "ai_sessions" ADD CONSTRAINT "ai_sessions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_sessions" ADD CONSTRAINT "ai_sessions_organization_id_user_id_fkey" FOREIGN KEY ("organization_id", "user_id") REFERENCES "memberships"("organization_id", "user_id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ai_messages" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "session_id" UUID NOT NULL,
  "role" "AiMessageRole" NOT NULL,
  "content" VARCHAR(6000) NOT NULL,
  "citations" JSONB NOT NULL DEFAULT '[]',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ai_messages_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ai_messages_organization_id_session_id_created_at_id_idx" ON "ai_messages"("organization_id", "session_id", "created_at", "id");
ALTER TABLE "ai_messages" ADD CONSTRAINT "ai_messages_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_messages" ADD CONSTRAINT "ai_messages_organization_id_session_id_fkey" FOREIGN KEY ("organization_id", "session_id") REFERENCES "ai_sessions"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ai_usage_records" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "provider" VARCHAR(80) NOT NULL,
  "model" VARCHAR(120) NOT NULL,
  "prompt_tokens" INTEGER NOT NULL DEFAULT 0,
  "completion_tokens" INTEGER NOT NULL DEFAULT 0,
  "latency_ms" INTEGER NOT NULL,
  "succeeded" BOOLEAN NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ai_usage_records_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ai_usage_records_tokens_check" CHECK ("prompt_tokens" >= 0 AND "completion_tokens" >= 0),
  CONSTRAINT "ai_usage_records_latency_check" CHECK ("latency_ms" >= 0)
);
CREATE INDEX "ai_usage_records_organization_id_user_id_created_at_idx" ON "ai_usage_records"("organization_id", "user_id", "created_at");
CREATE INDEX "ai_usage_records_organization_id_created_at_succeeded_idx" ON "ai_usage_records"("organization_id", "created_at", "succeeded");
ALTER TABLE "ai_usage_records" ADD CONSTRAINT "ai_usage_records_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_usage_records" ADD CONSTRAINT "ai_usage_records_organization_id_user_id_fkey" FOREIGN KEY ("organization_id", "user_id") REFERENCES "memberships"("organization_id", "user_id") ON DELETE CASCADE ON UPDATE CASCADE;
