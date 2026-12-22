CREATE TYPE "KnowledgeSourceStatus" AS ENUM ('UPLOADED', 'INDEXING', 'INDEXED', 'FAILED');

CREATE TABLE "knowledge_source_files" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "article_id" UUID NOT NULL,
  "article_version" INTEGER NOT NULL,
  "version" INTEGER NOT NULL,
  "storage_key" VARCHAR(512) NOT NULL,
  "file_name" VARCHAR(255) NOT NULL,
  "media_type" VARCHAR(100) NOT NULL,
  "byte_size" INTEGER NOT NULL,
  "sha256" CHAR(64) NOT NULL,
  "extracted_text" TEXT,
  "status" "KnowledgeSourceStatus" NOT NULL DEFAULT 'UPLOADED',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "last_error" VARCHAR(500),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "knowledge_source_files_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "knowledge_source_files_byte_size_check" CHECK ("byte_size" > 0 AND "byte_size" <= 2097152),
  CONSTRAINT "knowledge_source_files_attempts_check" CHECK ("attempts" >= 0)
);

CREATE UNIQUE INDEX "knowledge_source_files_storage_key_key" ON "knowledge_source_files"("storage_key");
CREATE UNIQUE INDEX "knowledge_source_files_organization_id_article_id_version_key" ON "knowledge_source_files"("organization_id", "article_id", "version");
CREATE INDEX "knowledge_source_files_organization_id_article_id_status_created_at_idx" ON "knowledge_source_files"("organization_id", "article_id", "status", "created_at");
CREATE INDEX "knowledge_source_files_organization_id_sha256_idx" ON "knowledge_source_files"("organization_id", "sha256");

ALTER TABLE "knowledge_source_files" ADD CONSTRAINT "knowledge_source_files_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "knowledge_source_files" ADD CONSTRAINT "knowledge_source_files_organization_id_article_id_fkey" FOREIGN KEY ("organization_id", "article_id") REFERENCES "knowledge_articles"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "knowledge_source_files" ADD CONSTRAINT "knowledge_source_files_organization_id_article_id_article_version_fkey" FOREIGN KEY ("organization_id", "article_id", "article_version") REFERENCES "knowledge_article_versions"("organization_id", "article_id", "version") ON DELETE CASCADE ON UPDATE CASCADE;
