import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Worker } from 'bullmq';
import { KnowledgeRagService } from './knowledge-rag.service';
import { configuredAiProvider } from './ai-provider';

@Injectable()
export class AiEmbeddingWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AiEmbeddingWorker.name);
  private worker?: Worker;

  constructor(private readonly rag: KnowledgeRagService) {}

  onModuleInit() {
    if (!configuredAiProvider() || !process.env.REDIS_URL) {
      this.logger.log(
        'Embedding worker disabled until an approved provider and Redis are configured.',
      );
      return;
    }
    const redis = new URL(process.env.REDIS_URL);
    this.worker = new Worker(
      'ai-embedding-index',
      async (job) => {
        await this.rag.indexSource(
          job.data.organizationId as string,
          job.data.sourceFileId as string,
        );
      },
      {
        connection: {
          host: redis.hostname,
          port: Number(redis.port || 6379),
          username: redis.username || undefined,
          password: redis.password || undefined,
          tls: redis.protocol === 'rediss:' ? {} : undefined,
        },
        concurrency: 1,
      },
    );
    this.worker.on('failed', (job, error) =>
      this.logger.error(`Embedding job ${job?.id ?? 'unknown'} failed: ${error.message}`),
    );
  }

  async onModuleDestroy() {
    await this.worker?.close();
  }
}
