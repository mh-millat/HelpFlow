import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { createHash, randomUUID } from 'node:crypto';
import { Prisma } from '../generated/prisma/client';
import {
  OrganizationRole,
  ReplyVisibility,
  TicketAttachmentStatus,
} from '../generated/prisma/enums';
import { PrismaService } from '../database/prisma.service';
import { ClamAvScanner, type MalwareScanner } from './malware-scanner';

export const MAX_ATTACHMENT_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_ATTACHMENT_MESSAGE_BYTES = 25 * 1024 * 1024;
const attachmentTypes = new Map([
  ['.pdf', 'application/pdf'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.txt', 'text/plain'],
]);

export function validateTicketAttachment(fileName: string, mediaType: string, bytes: Buffer) {
  const extension = fileName.slice(fileName.lastIndexOf('.')).toLowerCase();
  const expected = attachmentTypes.get(extension);
  if (!expected || mediaType.toLowerCase().split(';')[0].trim() !== expected)
    throw new BadRequestException(
      'Attachment type must match an allowed PDF, image, or text format.',
    );
  if (!bytes.length || bytes.length > MAX_ATTACHMENT_FILE_BYTES)
    throw new BadRequestException('Each attachment must be between 1 byte and 10 MiB.');
  let valid = false;
  switch (extension) {
    case '.pdf':
      valid = bytes.subarray(0, 5).toString('ascii') === '%PDF-';
      break;
    case '.png':
      valid = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
      break;
    case '.jpg':
    case '.jpeg':
      valid = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
      break;
    case '.webp':
      valid =
        bytes.length >= 12 &&
        bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
        bytes.subarray(8, 12).toString('ascii') === 'WEBP';
      break;
    case '.txt':
      try {
        new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        valid = !bytes.includes(0);
      } catch {
        valid = false;
      }
      break;
  }
  if (!valid)
    throw new BadRequestException('Attachment contents do not match the declared file type.');
  const safeFileName = fileName
    .replace(/[\\/]/g, '_')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, 255);
  if (!safeFileName) throw new BadRequestException('Attachment file name is invalid.');
  return { fileName: safeFileName, mediaType: expected };
}

@Injectable()
export class TicketAttachmentsService {
  private readonly s3?: S3Client;
  private readonly bucket: string;
  private readonly scanner: MalwareScanner;

  constructor(private readonly prisma: PrismaService) {
    this.scanner = new ClamAvScanner();
    const endpoint = process.env.S3_ENDPOINT;
    const region = process.env.S3_REGION;
    this.bucket = process.env.S3_BUCKET ?? '';
    if (
      endpoint &&
      region &&
      this.bucket &&
      process.env.S3_ACCESS_KEY_ID &&
      process.env.S3_SECRET_ACCESS_KEY
    ) {
      this.s3 = new S3Client({
        endpoint,
        region,
        forcePathStyle: true,
        credentials: {
          accessKeyId: process.env.S3_ACCESS_KEY_ID,
          secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
        },
      });
    }
  }

  private ticketScope(
    organizationId: string,
    ticketId: string,
    userId: string,
    role: OrganizationRole,
  ) {
    return {
      id: ticketId,
      organizationId,
      ...(role === OrganizationRole.CUSTOMER
        ? { customer: { is: { accountUserId: userId } } }
        : role === OrganizationRole.AGENT || role === OrganizationRole.SUPERVISOR
          ? { assignee: { is: { userId } } }
          : {}),
    };
  }

  async upload(
    organizationId: string,
    ticketId: string,
    replyId: string,
    userId: string,
    role: OrganizationRole,
    file?: Express.Multer.File,
  ) {
    if (!this.s3)
      throw new ServiceUnavailableException('Private attachment storage is not configured.');
    if (!file) throw new BadRequestException('Choose a file to attach.');
    if (file.size !== file.buffer.length)
      throw new BadRequestException(
        'Attachment size metadata does not match the uploaded contents.',
      );
    const checked = validateTicketAttachment(file.originalname, file.mimetype, file.buffer);
    const ticket = await this.prisma.ticket.findFirst({
      where: this.ticketScope(organizationId, ticketId, userId, role),
      select: { id: true },
    });
    if (!ticket) throw new NotFoundException('Ticket not found.');
    const id = randomUUID();
    const digest = createHash('sha256').update(file.buffer).digest('hex');
    const quarantineKey = `attachments/quarantine/${organizationId}/${ticketId}/${replyId}/${id}`;
    const cleanKey = `attachments/clean/${organizationId}/${ticketId}/${replyId}/${id}`;
    const record = await this.prisma.$transaction(async (tx) => {
      const replies = await tx.$queryRaw<
        Array<{ author_user_id: string | null; visibility: string }>
      >(Prisma.sql`SELECT author_user_id, visibility::text AS visibility
        FROM ticket_replies
        WHERE organization_id = ${organizationId}::uuid
          AND ticket_id = ${ticketId}::uuid
          AND id = ${replyId}::uuid
        FOR UPDATE`);
      const reply = replies[0];
      if (!reply) throw new NotFoundException('Ticket reply not found.');
      if (
        role === OrganizationRole.CUSTOMER &&
        (reply.visibility !== ReplyVisibility.PUBLIC || reply.author_user_id !== userId)
      )
        throw new ForbiddenException(
          'Customers may attach files only to their own public replies.',
        );
      const total = await tx.ticketAttachment.aggregate({
        where: {
          organizationId,
          ticketId,
          replyId,
          status: { in: [TicketAttachmentStatus.QUARANTINED, TicketAttachmentStatus.CLEAN] },
        },
        _sum: { byteSize: true },
      });
      if ((total._sum.byteSize ?? 0) + file.buffer.length > MAX_ATTACHMENT_MESSAGE_BYTES)
        throw new BadRequestException('Attachments on one message cannot exceed 25 MiB total.');
      return tx.ticketAttachment.create({
        data: {
          id,
          organizationId,
          ticketId,
          replyId,
          uploadedById: userId,
          fileName: checked.fileName,
          mediaType: checked.mediaType,
          storageKey: quarantineKey,
          byteSize: file.buffer.length,
          sha256: digest,
          status: TicketAttachmentStatus.QUARANTINED,
        },
        select: { id: true },
      });
    });
    try {
      await this.s3.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: quarantineKey,
          Body: file.buffer,
          ContentType: checked.mediaType,
          ServerSideEncryption: 'AES256',
          Metadata: { organizationid: organizationId, sha256: digest },
        }),
      );
      const verdict = await this.scanner.scan(file.buffer);
      if (verdict === 'INFECTED') {
        await this.reject(record.id, organizationId, quarantineKey, 'MALWARE_DETECTED');
        throw new BadRequestException('The attachment was rejected by the malware scanner.');
      }
      await this.s3.send(
        new CopyObjectCommand({
          Bucket: this.bucket,
          Key: cleanKey,
          CopySource: `${this.bucket}/${quarantineKey.split('/').map(encodeURIComponent).join('/')}`,
          ContentType: checked.mediaType,
          MetadataDirective: 'REPLACE',
          Metadata: { organizationid: organizationId, sha256: digest, scanned: 'clean' },
          ServerSideEncryption: 'AES256',
        }),
      );
      await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: quarantineKey }));
      return await this.prisma.ticketAttachment.update({
        where: { id: record.id },
        data: {
          status: TicketAttachmentStatus.CLEAN,
          storageKey: cleanKey,
          scanner: 'clamav',
          scannedAt: new Date(),
        },
        select: {
          id: true,
          fileName: true,
          mediaType: true,
          byteSize: true,
          sha256: true,
          status: true,
          createdAt: true,
        },
      });
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      await this.reject(record.id, organizationId, quarantineKey, 'SCAN_OR_STORAGE_FAILED');
      await this.s3
        .send(new DeleteObjectCommand({ Bucket: this.bucket, Key: cleanKey }))
        .catch(() => undefined);
      if (error instanceof ServiceUnavailableException) throw error;
      throw new ServiceUnavailableException(
        'Attachment storage or malware scanning is temporarily unavailable.',
      );
    }
  }

  private async reject(
    id: string,
    organizationId: string,
    quarantineKey: string,
    failureCode: string,
  ) {
    await this.prisma.ticketAttachment
      .updateMany({
        where: { id, organizationId, status: TicketAttachmentStatus.QUARANTINED },
        data: {
          status: TicketAttachmentStatus.REJECTED,
          failureCode,
          scannedAt: new Date(),
          scanner: 'clamav',
        },
      })
      .catch(() => undefined);
    await this.s3
      ?.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: quarantineKey }))
      .catch(() => undefined);
  }

  async download(
    organizationId: string,
    ticketId: string,
    attachmentId: string,
    userId: string,
    role: OrganizationRole,
  ) {
    if (!this.s3)
      throw new ServiceUnavailableException('Private attachment storage is not configured.');
    const attachment = await this.prisma.ticketAttachment.findFirst({
      where: {
        id: attachmentId,
        organizationId,
        ticketId,
        status: TicketAttachmentStatus.CLEAN,
        ticket: { is: this.ticketScope(organizationId, ticketId, userId, role) },
        ...(role === OrganizationRole.CUSTOMER
          ? { reply: { is: { visibility: ReplyVisibility.PUBLIC } } }
          : {}),
      },
      select: { storageKey: true, fileName: true, mediaType: true, byteSize: true, sha256: true },
    });
    if (!attachment) throw new NotFoundException('Attachment not found.');
    try {
      const object = await this.s3.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: attachment.storageKey }),
      );
      if (!object.Body) throw new Error('Attachment body missing');
      const bytes = Buffer.from(await object.Body.transformToByteArray());
      if (
        bytes.length !== attachment.byteSize ||
        createHash('sha256').update(bytes).digest('hex') !== attachment.sha256
      )
        throw new Error('Attachment integrity check failed');
      return {
        bytes,
        fileName: attachment.fileName,
        mediaType: attachment.mediaType,
        byteSize: attachment.byteSize,
      };
    } catch {
      throw new ServiceUnavailableException('Attachment could not be verified for download.');
    }
  }
}
