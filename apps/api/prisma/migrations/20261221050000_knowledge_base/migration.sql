CREATE TYPE "KnowledgeArticleStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');
CREATE TYPE "KnowledgeVisibility" AS ENUM ('PUBLIC', 'PRIVATE');
CREATE TYPE "KnowledgeFeedbackVote" AS ENUM ('HELPFUL', 'NOT_HELPFUL');

CREATE TABLE "knowledge_categories" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "name" VARCHAR(80) NOT NULL,
  "slug" VARCHAR(100) NOT NULL,
  "description" VARCHAR(400),
  "position" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "knowledge_categories_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "knowledge_tags" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "name" VARCHAR(40) NOT NULL,
  "slug" VARCHAR(50) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "knowledge_tags_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "knowledge_articles" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "category_id" UUID,
  "locale" VARCHAR(16) NOT NULL DEFAULT 'en',
  "translation_group_id" UUID NOT NULL,
  "title" VARCHAR(180) NOT NULL,
  "slug" VARCHAR(200) NOT NULL,
  "summary" VARCHAR(500) NOT NULL,
  "content" TEXT NOT NULL,
  "visibility" "KnowledgeVisibility" NOT NULL DEFAULT 'PRIVATE',
  "status" "KnowledgeArticleStatus" NOT NULL DEFAULT 'DRAFT',
  "published_at" TIMESTAMPTZ(3),
  "archived_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "knowledge_articles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "knowledge_article_tags" (
  "organization_id" UUID NOT NULL,
  "article_id" UUID NOT NULL,
  "tag_id" UUID NOT NULL,
  CONSTRAINT "knowledge_article_tags_pkey" PRIMARY KEY ("organization_id", "article_id", "tag_id")
);

CREATE TABLE "knowledge_article_versions" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "article_id" UUID NOT NULL,
  "version" INTEGER NOT NULL,
  "title" VARCHAR(180) NOT NULL,
  "slug" VARCHAR(200) NOT NULL,
  "summary" VARCHAR(500) NOT NULL,
  "content" TEXT NOT NULL,
  "visibility" "KnowledgeVisibility" NOT NULL,
  "category_id" UUID,
  "tag_ids" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  "locale" VARCHAR(16) NOT NULL DEFAULT 'en',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "knowledge_article_versions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "knowledge_feedback" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "article_id" UUID NOT NULL,
  "voter_id" UUID NOT NULL,
  "vote" "KnowledgeFeedbackVote" NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "knowledge_feedback_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "knowledge_categories_organization_id_id_key" ON "knowledge_categories"("organization_id", "id");
CREATE UNIQUE INDEX "knowledge_categories_organization_id_slug_key" ON "knowledge_categories"("organization_id", "slug");
CREATE INDEX "knowledge_categories_organization_id_position_name_idx" ON "knowledge_categories"("organization_id", "position", "name");
CREATE UNIQUE INDEX "knowledge_tags_organization_id_id_key" ON "knowledge_tags"("organization_id", "id");
CREATE UNIQUE INDEX "knowledge_tags_organization_id_slug_key" ON "knowledge_tags"("organization_id", "slug");
CREATE INDEX "knowledge_tags_organization_id_name_idx" ON "knowledge_tags"("organization_id", "name");
CREATE UNIQUE INDEX "knowledge_articles_organization_id_id_key" ON "knowledge_articles"("organization_id", "id");
CREATE UNIQUE INDEX "knowledge_articles_organization_id_slug_key" ON "knowledge_articles"("organization_id", "slug");
CREATE UNIQUE INDEX "knowledge_articles_organization_id_translation_group_id_locale_key" ON "knowledge_articles"("organization_id", "translation_group_id", "locale");
CREATE INDEX "knowledge_articles_organization_id_visibility_status_updated_at_id_idx" ON "knowledge_articles"("organization_id", "visibility", "status", "updated_at", "id");
CREATE INDEX "knowledge_articles_organization_id_locale_visibility_status_published_at_id_idx" ON "knowledge_articles"("organization_id", "locale", "visibility", "status", "published_at", "id");
CREATE INDEX "knowledge_articles_organization_id_category_id_visibility_status_updated_at_idx" ON "knowledge_articles"("organization_id", "category_id", "visibility", "status", "updated_at");
CREATE INDEX "knowledge_articles_organization_id_published_at_id_idx" ON "knowledge_articles"("organization_id", "published_at", "id");
CREATE INDEX "knowledge_article_tags_organization_id_tag_id_article_id_idx" ON "knowledge_article_tags"("organization_id", "tag_id", "article_id");
CREATE UNIQUE INDEX "knowledge_article_versions_organization_id_article_id_version_key" ON "knowledge_article_versions"("organization_id", "article_id", "version");
CREATE INDEX "knowledge_article_versions_organization_id_article_id_created_at_id_idx" ON "knowledge_article_versions"("organization_id", "article_id", "created_at", "id");
CREATE UNIQUE INDEX "knowledge_feedback_organization_id_article_id_voter_id_key" ON "knowledge_feedback"("organization_id", "article_id", "voter_id");
CREATE INDEX "knowledge_feedback_organization_id_article_id_vote_idx" ON "knowledge_feedback"("organization_id", "article_id", "vote");

ALTER TABLE "knowledge_categories" ADD CONSTRAINT "knowledge_categories_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "knowledge_tags" ADD CONSTRAINT "knowledge_tags_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "knowledge_articles" ADD CONSTRAINT "knowledge_articles_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "knowledge_articles" ADD CONSTRAINT "knowledge_articles_organization_id_category_id_fkey" FOREIGN KEY ("organization_id", "category_id") REFERENCES "knowledge_categories"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "knowledge_article_tags" ADD CONSTRAINT "knowledge_article_tags_organization_id_article_id_fkey" FOREIGN KEY ("organization_id", "article_id") REFERENCES "knowledge_articles"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "knowledge_article_tags" ADD CONSTRAINT "knowledge_article_tags_organization_id_tag_id_fkey" FOREIGN KEY ("organization_id", "tag_id") REFERENCES "knowledge_tags"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "knowledge_article_versions" ADD CONSTRAINT "knowledge_article_versions_organization_id_article_id_fkey" FOREIGN KEY ("organization_id", "article_id") REFERENCES "knowledge_articles"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "knowledge_feedback" ADD CONSTRAINT "knowledge_feedback_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "knowledge_feedback" ADD CONSTRAINT "knowledge_feedback_organization_id_article_id_fkey" FOREIGN KEY ("organization_id", "article_id") REFERENCES "knowledge_articles"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;
