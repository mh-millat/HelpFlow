import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Queue } from 'bullmq';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { configuredAiProvider } from './ai-provider';

export type RetrievalAccess = 'PUBLIC' | 'STAFF';
export type RetrievedChunk = {
  id: string;
  articleId: string;
  articleTitle: string;
  articleSlug: string;
  articleVisibility: 'PUBLIC' | 'PRIVATE';
  sourceFileName: string;
  sourceVersion: number;
  content: string;
  similarity: number;
};

export function splitKnowledgeText(input: string, size = 2400, overlap = 300): string[] {
  const text = input.replace(/\r\n?/g, '\n').trim();
  if (!text) return [];
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + size, text.length);
    if (end < text.length) {
      const boundary = text.lastIndexOf('\n', end);
      if (boundary > start + Math.floor(size * 0.6)) end = boundary;
    }
    const chunk = text.slice(start, end).trim();
    if (chunk) chunks.push(chunk);
    if (end >= text.length) break;
    start = Math.max(start + 1, end - overlap);
  }
  return chunks;
}

export function retrievalVisibility(access: RetrievalAccess) {
  return access === 'PUBLIC'
    ? { status: 'PUBLISHED' as const, visibility: 'PUBLIC' as const, archivedAt: null }
    : { status: { in: ['DRAFT', 'PUBLISHED'] as const }, archivedAt: null };
}

@Injectable()
export class KnowledgeRagService {
  private readonly provider = configuredAiProvider();

  constructor(private readonly prisma: PrismaService) {}

  get providerName() {
    return this.provider?.name ?? null;
  }

  async indexSource(organizationId: string, sourceFileId: string): Promise<void> {
    const source = await this.prisma.knowledgeSourceFile.findFirst({
      where: { id: sourceFileId, organizationId, status: 'INDEXED', extractedText: { not: null } },
      select: { id: true, articleId: true, extractedText: true },
    });
    if (!source?.extractedText) return;
    const chunks = splitKnowledgeText(source.extractedText);
    if (!chunks.length) return;
    const rows = chunks.map((content, chunkIndex) => ({
      id: randomUUID(),
      organizationId,
      articleId: source.articleId,
      sourceFileId,
      chunkIndex,
      content,
    }));
    await this.prisma.knowledgeChunk.createMany({ data: rows, skipDuplicates: true });
    const persistedRows = await this.prisma.knowledgeChunk.findMany({
      where: { organizationId, sourceFileId },
      select: { id: true, content: true },
      orderBy: { chunkIndex: 'asc' },
    });
    const config = await this.prisma.aiAssistantConfig.findUnique({
      where: { organizationId },
      select: { enabled: true },
    });
    if (!this.provider || !config?.enabled) return;
    await this.prisma.knowledgeChunk.updateMany({
      where: { organizationId, sourceFileId },
      data: { embeddingStatus: 'INDEXING', attempts: { increment: 1 }, lastError: null },
    });
    try {
      for (let offset = 0; offset < persistedRows.length; offset += 32) {
        const batch = persistedRows.slice(offset, offset + 32);
        const vectors = await this.provider.embed(batch.map(({ content }) => content));
        if (vectors.length !== batch.length || vectors.some((vector) => vector.length !== 1536)) {
          throw new Error('Embedding dimensions did not match the configured vector store.');
        }
        for (let index = 0; index < batch.length; index += 1) {
          const vector = `[${vectors[index].join(',')}]`;
          await this.prisma.$executeRaw(
            Prisma.sql`UPDATE knowledge_chunks SET embedding = ${vector}::vector, embedding_status = 'INDEXED', last_error = NULL WHERE organization_id = ${organizationId}::uuid AND id = ${batch[index].id}::uuid`,
          );
        }
      }
    } catch (error) {
      await this.prisma.knowledgeChunk.updateMany({
        where: { organizationId, sourceFileId, embeddingStatus: { not: 'INDEXED' } },
        data: {
          embeddingStatus: 'FAILED',
          lastError: 'Embedding indexing failed; the job will retry when attempts remain.',
        },
      });
      throw error;
    }
  }

  async enqueueOrganization(organizationId: string): Promise<void> {
    if (!this.provider || !process.env.REDIS_URL) return;
    const redis = new URL(process.env.REDIS_URL);
    const queue = new Queue('ai-embedding-index', {
      connection: {
        host: redis.hostname,
        port: Number(redis.port || 6379),
        username: redis.username || undefined,
        password: redis.password || undefined,
        tls: redis.protocol === 'rediss:' ? {} : undefined,
      },
    });
    try {
      let cursor: string | undefined;
      for (;;) {
        const sources = await this.prisma.knowledgeSourceFile.findMany({
          where: { organizationId, status: 'INDEXED', extractedText: { not: null } },
          select: { id: true },
          orderBy: { id: 'asc' },
          take: 200,
          ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        });
        if (!sources.length) break;
        await queue.addBulk(
          sources.map(({ id }) => ({
            name: 'embed-source',
            data: { organizationId, sourceFileId: id },
            opts: {
              jobId: `${organizationId}-${id}`,
              attempts: 4,
              backoff: { type: 'exponential' as const, delay: 1500 },
              removeOnComplete: 1000,
              removeOnFail: 5000,
            },
          })),
        );
        if (sources.length < 200) break;
        cursor = sources[sources.length - 1].id;
      }
    } finally {
      await queue.close();
    }
  }

  async retrieve(
    organizationId: string,
    query: string,
    access: RetrievalAccess,
    limit = 6,
  ): Promise<RetrievedChunk[]> {
    if (!this.provider) throw new Error('An approved AI provider is not configured.');
    const [embedding] = await this.provider.embed([query]);
    if (
      !embedding ||
      embedding.length !== 1536 ||
      embedding.some((value) => !Number.isFinite(value))
    ) {
      throw new Error('Embedding provider returned an invalid vector.');
    }
    const vector = `[${embedding.join(',')}]`;
    const rows =
      access === 'PUBLIC'
        ? await this.prisma.$queryRaw<RetrievedChunk[]>(Prisma.sql`
          SELECT c.id, a.id AS "articleId", a.title AS "articleTitle", a.slug AS "articleSlug",
            a.visibility AS "articleVisibility", s.file_name AS "sourceFileName", s.version AS "sourceVersion",
            c.content, GREATEST(0, 1 - (c.embedding <=> ${vector}::vector)) AS similarity
          FROM knowledge_chunks c
          JOIN knowledge_articles a ON a.organization_id = c.organization_id AND a.id = c.article_id
          JOIN knowledge_source_files s ON s.organization_id = c.organization_id AND s.article_id = c.article_id AND s.id = c.source_file_id
          WHERE c.organization_id = ${organizationId}::uuid AND c.embedding IS NOT NULL AND c.embedding_status = 'INDEXED'
            AND s.status = 'INDEXED' AND a.status = 'PUBLISHED' AND a.visibility = 'PUBLIC' AND a.archived_at IS NULL
          ORDER BY c.embedding <=> ${vector}::vector LIMIT ${limit}`)
        : await this.prisma.$queryRaw<RetrievedChunk[]>(Prisma.sql`
          SELECT c.id, a.id AS "articleId", a.title AS "articleTitle", a.slug AS "articleSlug",
            a.visibility AS "articleVisibility", s.file_name AS "sourceFileName", s.version AS "sourceVersion",
            c.content, GREATEST(0, 1 - (c.embedding <=> ${vector}::vector)) AS similarity
          FROM knowledge_chunks c
          JOIN knowledge_articles a ON a.organization_id = c.organization_id AND a.id = c.article_id
          JOIN knowledge_source_files s ON s.organization_id = c.organization_id AND s.article_id = c.article_id AND s.id = c.source_file_id
          WHERE c.organization_id = ${organizationId}::uuid AND c.embedding IS NOT NULL AND c.embedding_status = 'INDEXED'
            AND s.status = 'INDEXED' AND a.status IN ('DRAFT', 'PUBLISHED') AND a.archived_at IS NULL
          ORDER BY c.embedding <=> ${vector}::vector LIMIT ${limit}`);
    return rows;
  }
}
