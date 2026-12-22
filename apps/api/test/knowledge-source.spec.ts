import { BadRequestException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  KnowledgeSourceService,
  validateKnowledgeUpload,
} from '../src/knowledge/knowledge-source.service';
import {
  KnowledgeIndexWorker,
  extractKnowledgeText,
} from '../src/knowledge/knowledge-index.worker';

describe('knowledge source files', () => {
  beforeEach(() => {
    process.env.REDIS_URL = 'redis://127.0.0.1:6379';
    process.env.S3_ENDPOINT = 'http://127.0.0.1:9000';
    process.env.S3_REGION = 'us-east-1';
    process.env.S3_BUCKET = 'knowledge-test';
    process.env.S3_ACCESS_KEY_ID = 'test';
    process.env.S3_SECRET_ACCESS_KEY = 'test';
  });

  it('validates supported type, size, and UTF-8 content', () => {
    expect(validateKnowledgeUpload('guide.md', 'text/markdown', Buffer.from('# Guide'))).toBe(
      'text/markdown',
    );
    expect(() =>
      validateKnowledgeUpload('payload.pdf', 'application/pdf', Buffer.from('x')),
    ).toThrow(BadRequestException);
    expect(() =>
      validateKnowledgeUpload('guide.txt', 'text/plain', Buffer.alloc(2 * 1024 * 1024 + 1)),
    ).toThrow(BadRequestException);
    expect(() => validateKnowledgeUpload('guide.txt', 'text/plain', Buffer.from([0xff]))).toThrow(
      BadRequestException,
    );
  });

  it('does not store a file when the article is outside the requested tenant', async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const prisma = {
      knowledgeArticle: { findFirst },
      knowledgeArticleVersion: { findFirst: vi.fn() },
      knowledgeSourceFile: { findFirst: vi.fn() },
    };
    const service = new KnowledgeSourceService(prisma as never);
    const send = vi.fn();
    (service as unknown as { s3: { send: typeof send; destroy: () => void } }).s3 = {
      send,
      destroy: vi.fn(),
    };
    await expect(
      service.upload('tenant-a', 'article-b', {
        originalname: 'a.txt',
        mimetype: 'text/plain',
        buffer: Buffer.from('a'),
        size: 1,
      } as Express.Multer.File),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(findFirst).toHaveBeenCalledWith({
      where: { id: 'article-b', organizationId: 'tenant-a' },
      select: { id: true },
    });
    expect(send).not.toHaveBeenCalled();
    await service.onModuleDestroy();
  });

  it('replaces by creating a new source version and a deduplicated indexing job', async () => {
    const create = vi.fn().mockImplementation(({ data }) => Promise.resolve(data));
    const findFirst = vi
      .fn()
      .mockResolvedValueOnce({ id: 'article' })
      .mockResolvedValueOnce({ version: 4 })
      .mockResolvedValueOnce({ version: 2 });
    const service = new KnowledgeSourceService({
      knowledgeArticle: { findFirst },
      knowledgeArticleVersion: { findFirst },
      knowledgeSourceFile: { findFirst, create },
    } as never);
    (service as unknown as { s3: { send: () => Promise<void>; destroy: () => void } }).s3 = {
      send: vi.fn().mockResolvedValue(undefined),
      destroy: vi.fn(),
    };
    const add = vi.fn().mockResolvedValue(undefined);
    (service as unknown as { queue: { add: typeof add; close: () => Promise<void> } }).queue = {
      add,
      close: vi.fn().mockResolvedValue(undefined),
    };
    const result = await service.upload('tenant-a', 'article', {
      originalname: 'guide.txt',
      mimetype: 'text/plain',
      buffer: Buffer.from('New content'),
      size: 11,
    } as Express.Multer.File);
    expect(result.version).toBe(3);
    expect(result.articleVersion).toBe(4);
    expect(result.organizationId).toBe('tenant-a');
    expect(add).toHaveBeenCalledWith(
      'index-source',
      { sourceId: result.id, organizationId: 'tenant-a' },
      expect.objectContaining({ jobId: result.id, attempts: 5 }),
    );
    await service.onModuleDestroy();
  });

  it('extracts safe UTF-8 text and rejects binary or empty content', () => {
    expect(extractKnowledgeText(Buffer.from('one\r\ntwo\0'))).toBe('one\ntwo');
    expect(() => extractKnowledgeText(Buffer.from([0xff]))).toThrow();
    expect(() => extractKnowledgeText(Buffer.from('  '))).toThrow();
  });

  it('records a failed indexing attempt for BullMQ retry tracking', async () => {
    const update = vi.fn().mockResolvedValue({});
    const source = {
      storageKey: 'tenant-a/article/source',
      id: 'source',
      organizationId: 'tenant-a',
    };
    const findFirst = vi.fn().mockResolvedValue(source);
    const worker = new KnowledgeIndexWorker({
      knowledgeSourceFile: { findFirst, update },
    } as never);
    (worker as unknown as { s3: { send: () => Promise<never>; destroy: () => void } }).s3 = {
      send: vi.fn().mockRejectedValue(new Error('storage down')),
      destroy: vi.fn(),
    };
    const job = {
      data: { sourceId: 'source', organizationId: 'tenant-a' },
      attemptsMade: 2,
    } as never;
    await expect(
      (worker as unknown as { process: (j: never, b: string) => Promise<void> }).process(
        job,
        'bucket',
      ),
    ).rejects.toThrow('storage down');
    expect(update).toHaveBeenLastCalledWith({
      where: { id: 'source' },
      data: {
        status: 'FAILED',
        attempts: 3,
        lastError: 'Source indexing failed; the job will retry when attempts remain.',
      },
    });
    await worker.onModuleDestroy();
  });

  it('stores extracted text and marks a source indexed after integrity verification', async () => {
    const content = Buffer.from('Searchable source text');
    const { createHash } = await import('node:crypto');
    const update = vi.fn().mockResolvedValue({});
    const source = {
      storageKey: 'key',
      sha256: createHash('sha256').update(content).digest('hex'),
    };
    const worker = new KnowledgeIndexWorker({
      knowledgeSourceFile: { findFirst: vi.fn().mockResolvedValue(source), update },
    } as never);
    const send = vi.fn().mockResolvedValue({ Body: { transformToByteArray: () => content } });
    (worker as unknown as { s3: { send: typeof send; destroy: () => void } }).s3 = {
      send,
      destroy: vi.fn(),
    };
    const job = {
      data: { sourceId: 'source', organizationId: 'tenant-a' },
      attemptsMade: 0,
    } as never;
    await (worker as unknown as { process: (j: never, b: string) => Promise<void> }).process(
      job,
      'bucket',
    );
    expect(update).toHaveBeenLastCalledWith({
      where: { id: 'source' },
      data: { status: 'INDEXED', extractedText: 'Searchable source text', lastError: null },
    });
    await worker.onModuleDestroy();
  });
});
