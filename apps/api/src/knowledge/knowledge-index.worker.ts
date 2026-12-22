import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import { Worker, type Job } from 'bullmq';
import { createHash } from 'node:crypto';
import { PrismaService } from '../database/prisma.service';
import { KnowledgeRagService } from '../ai/knowledge-rag.service';

export function extractKnowledgeText(bytes: Uint8Array): string {
  const value = new TextDecoder('utf-8', { fatal: true })
    .decode(bytes)
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
  if (!value || value.length > 2_000_000)
    throw new Error('Extracted text is empty or exceeds the indexing limit.');
  return value;
}

@Injectable()
export class KnowledgeIndexWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(KnowledgeIndexWorker.name);
  private worker?: Worker;
  private s3?: S3Client;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly rag?: KnowledgeRagService,
  ) {}

  onModuleInit() {
    const redisUrl = process.env.REDIS_URL;
    const endpoint = process.env.S3_ENDPOINT;
    const region = process.env.S3_REGION;
    const bucket = process.env.S3_BUCKET;
    const accessKeyId = process.env.S3_ACCESS_KEY_ID;
    const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;
    if (!redisUrl || !endpoint || !region || !bucket || !accessKeyId || !secretAccessKey) {
      this.logger.warn('Knowledge indexing worker disabled: Redis/S3 configuration is incomplete.');
      return;
    }
    const redis = new URL(redisUrl);
    this.s3 = new S3Client({
      endpoint,
      region,
      forcePathStyle: true,
      credentials: { accessKeyId, secretAccessKey },
    });
    this.worker = new Worker('knowledge-indexing', (job) => this.process(job, bucket), {
      connection: {
        host: redis.hostname,
        port: Number(redis.port || 6379),
        username: redis.username || undefined,
        password: redis.password || undefined,
        tls: redis.protocol === 'rediss:' ? {} : undefined,
      },
      concurrency: 2,
    });
    this.worker.on('failed', (job, error) =>
      this.logger.error(`Knowledge source job ${job?.id ?? 'unknown'} failed: ${error.message}`),
    );
  }

  private async process(job: Job<{ sourceId: string; organizationId: string }>, bucket: string) {
    const { sourceId, organizationId } = job.data;
    const source = await this.prisma.knowledgeSourceFile.findFirst({
      where: { id: sourceId, organizationId },
    });
    if (!source) return;
    await this.prisma.knowledgeSourceFile.update({
      where: { id: sourceId },
      data: { status: 'INDEXING', attempts: job.attemptsMade + 1, lastError: null },
    });
    try {
      const response = await this.s3!.send(
        new GetObjectCommand({ Bucket: bucket, Key: source.storageKey }),
      );
      if (!response.Body) throw new Error('Stored file has no content.');
      const bytes = Buffer.from(await response.Body.transformToByteArray());
      if (createHash('sha256').update(bytes).digest('hex') !== source.sha256) {
        throw new Error('Stored source integrity check failed.');
      }
      const extractedText = extractKnowledgeText(bytes);
      await this.prisma.knowledgeSourceFile.update({
        where: { id: sourceId },
        data: { status: 'INDEXED', extractedText, lastError: null },
      });
      await this.rag?.indexSource(organizationId, sourceId);
    } catch (error) {
      const message = 'Source indexing failed; the job will retry when attempts remain.';
      await this.prisma.knowledgeSourceFile.update({
        where: { id: sourceId },
        data: { status: 'FAILED', attempts: job.attemptsMade + 1, lastError: message },
      });
      throw error;
    }
  }

  async onModuleDestroy() {
    await this.worker?.close();
    this.s3?.destroy();
  }
}
