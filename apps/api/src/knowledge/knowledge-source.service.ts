import {
  BadRequestException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  S3Client,
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import { Queue } from 'bullmq';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaService } from '../database/prisma.service';

export const MAX_KNOWLEDGE_SOURCE_BYTES = 2 * 1024 * 1024;
const supported = new Map([
  ['.txt', 'text/plain'],
  ['.md', 'text/markdown'],
  ['.csv', 'text/csv'],
]);
const queueName = 'knowledge-indexing';

export function validateKnowledgeUpload(name: string, mediaType: string, bytes: Buffer): string {
  const extension = name.slice(name.lastIndexOf('.')).toLowerCase();
  const expected = supported.get(extension);
  if (!expected || mediaType.toLowerCase().split(';')[0].trim() !== expected) {
    throw new BadRequestException('Only UTF-8 TXT, Markdown, and CSV files are supported.');
  }
  if (!bytes.length || bytes.length > MAX_KNOWLEDGE_SOURCE_BYTES) {
    throw new BadRequestException('File must be between 1 byte and 2 MiB.');
  }
  const text = new TextDecoder('utf-8', { fatal: true });
  try {
    const value = text.decode(bytes);
    if (value.includes('\0')) throw new Error('binary');
  } catch {
    throw new BadRequestException('File must contain valid UTF-8 text.');
  }
  return expected;
}

@Injectable()
export class KnowledgeSourceService implements OnModuleDestroy {
  private readonly s3?: S3Client;
  private readonly queue?: Queue;
  private readonly bucket: string;

  constructor(private readonly prisma: PrismaService) {
    const endpoint = process.env.S3_ENDPOINT;
    const region = process.env.S3_REGION;
    this.bucket = process.env.S3_BUCKET ?? '';
    if (
      endpoint &&
      region &&
      this.bucket &&
      process.env.S3_ACCESS_KEY_ID &&
      process.env.S3_SECRET_ACCESS_KEY
    )
      this.s3 = new S3Client({
        endpoint,
        region,
        forcePathStyle: true,
        credentials: {
          accessKeyId: process.env.S3_ACCESS_KEY_ID,
          secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
        },
      });
    const redisUrl = process.env.REDIS_URL;
    if (redisUrl && this.s3) {
      const redis = new URL(redisUrl);
      this.queue = new Queue(queueName, {
        connection: {
          host: redis.hostname,
          port: Number(redis.port || 6379),
          username: redis.username || undefined,
          password: redis.password || undefined,
          tls: redis.protocol === 'rediss:' ? {} : undefined,
        },
      });
    }
  }

  async upload(organizationId: string, articleId: string, file?: Express.Multer.File) {
    if (!this.s3 || !this.queue)
      throw new ServiceUnavailableException(
        'Knowledge source storage and indexing are not configured.',
      );
    if (!file) throw new BadRequestException('A source file is required.');
    const mediaType = validateKnowledgeUpload(file.originalname, file.mimetype, file.buffer);
    const article = await this.prisma.knowledgeArticle.findFirst({
      where: { id: articleId, organizationId },
      select: { id: true },
    });
    if (!article) throw new NotFoundException('Knowledge article not found.');
    const articleRevision = await this.prisma.knowledgeArticleVersion.findFirst({
      where: { organizationId, articleId },
      orderBy: { version: 'desc' },
      select: { version: true },
    });
    if (!articleRevision) throw new NotFoundException('Knowledge article revision not found.');
    const latest = await this.prisma.knowledgeSourceFile.findFirst({
      where: { organizationId, articleId },
      orderBy: { version: 'desc' },
      select: { version: true },
    });
    const id = randomUUID();
    const key = `knowledge/${organizationId}/${articleId}/${id}`;
    const digest = createHash('sha256').update(file.buffer).digest('hex');
    try {
      await this.s3.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: file.buffer,
          ContentType: mediaType,
          Metadata: { organizationid: organizationId, articleid: articleId, sha256: digest },
        }),
      );
    } catch {
      throw new ServiceUnavailableException('Source file storage is temporarily unavailable.');
    }
    let source;
    try {
      source = await this.prisma.knowledgeSourceFile.create({
        data: {
          id,
          organizationId,
          articleId,
          articleVersion: articleRevision.version,
          version: (latest?.version ?? 0) + 1,
          storageKey: key,
          fileName: file.originalname.slice(0, 255),
          mediaType,
          byteSize: file.size,
          sha256: digest,
        },
      });
    } catch (error) {
      try {
        await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
      } catch {
        /* orphan cleanup is safe to retry operationally */
      }
      throw error;
    }
    try {
      await this.queue.add(
        'index-source',
        { sourceId: id, organizationId },
        {
          jobId: id,
          attempts: 5,
          backoff: { type: 'exponential', delay: 1000 },
          removeOnComplete: 1000,
          removeOnFail: 5000,
        },
      );
    } catch {
      await this.prisma.knowledgeSourceFile.update({
        where: { id },
        data: { status: 'FAILED', lastError: 'Index queue unavailable.' },
      });
      throw new ServiceUnavailableException(
        'Source file was stored but indexing could not be queued. Retry by uploading it again.',
      );
    }
    return source;
  }

  async list(organizationId: string, articleId: string) {
    const article = await this.prisma.knowledgeArticle.findFirst({
      where: { id: articleId, organizationId },
      select: { id: true },
    });
    if (!article) throw new NotFoundException('Knowledge article not found.');
    return this.prisma.knowledgeSourceFile.findMany({
      where: { organizationId, articleId },
      select: {
        id: true,
        version: true,
        fileName: true,
        mediaType: true,
        byteSize: true,
        status: true,
        attempts: true,
        lastError: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { version: 'desc' },
      take: 50,
    });
  }

  async readForOrganizationExport(organizationId: string, sourceFileId: string) {
    if (!this.s3)
      throw new ServiceUnavailableException(
        'Object storage is required to export organization source files.',
      );
    const source = await this.prisma.knowledgeSourceFile.findFirst({
      where: { id: sourceFileId, organizationId },
      select: {
        id: true,
        storageKey: true,
        fileName: true,
        mediaType: true,
        byteSize: true,
        sha256: true,
      },
    });
    if (!source) throw new NotFoundException('Organization source file not found.');
    try {
      const object = await this.s3.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: source.storageKey }),
      );
      if (!object.Body) throw new Error('source body missing');
      const bytes = Buffer.from(await object.Body.transformToByteArray());
      if (
        bytes.length !== source.byteSize ||
        createHash('sha256').update(bytes).digest('hex') !== source.sha256
      ) {
        throw new Error('source integrity check failed');
      }
      return {
        id: source.id,
        fileName: source.fileName,
        mediaType: source.mediaType,
        byteSize: source.byteSize,
        sha256: source.sha256,
        dataBase64: bytes.toString('base64'),
      };
    } catch {
      throw new ServiceUnavailableException(
        'An organization source file could not be verified for export.',
      );
    }
  }

  async onModuleDestroy() {
    await this.queue?.close();
    this.s3?.destroy();
  }
}
