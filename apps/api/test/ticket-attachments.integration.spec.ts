import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import { OrganizationRole } from '../src/generated/prisma/enums';
import { PrismaService } from '../src/database/prisma.service';
import { TicketAttachmentsService } from '../src/tickets/ticket-attachments.service';

const enabled = process.env.HF_RUN_DATABASE_INTEGRATION === '1' && Boolean(process.env.S3_ENDPOINT);

describe.runIf(enabled)('private ticket attachments against local S3 and ClamAV', () => {
  let prisma: PrismaService;
  let app: import('@nestjs/common').INestApplication;
  let attachments: TicketAttachmentsService;
  let organizationId: string | undefined;
  let userId: string | undefined;
  let ticketId: string;
  let replyId: string;

  beforeAll(async () => {
    process.env.S3_ENDPOINT ??= 'http://127.0.0.1:8333';
    process.env.MALWARE_SCANNER_PROVIDER = 'clamav';
    process.env.MALWARE_SCANNER_HOST = '127.0.0.1';
    process.env.MALWARE_SCANNER_PORT = '3310';
    const [{ NestFactory }, { AppModule }] = await Promise.all([
      import('@nestjs/core'),
      import('../src/app.module'),
    ]);
    app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
    await app.init();
    prisma = app.get(PrismaService);
    attachments = new TicketAttachmentsService(prisma);
    const suffix = randomUUID();
    const organization = await prisma.organization.create({
      data: { name: `Attachment integration ${suffix}`, slug: `attachment-${suffix}` },
    });
    organizationId = organization.id;
    const user = await prisma.user.create({
      data: {
        email: `attachment-${suffix}@example.test`,
        name: 'Attachment integration user',
        passwordHash: 'integration-only-not-used-for-login',
        emailVerifiedAt: new Date(),
      },
    });
    userId = user.id;
    await prisma.membership.create({
      data: { organizationId, userId, role: OrganizationRole.ADMIN },
    });
    const customer = await prisma.customer.create({
      data: { organizationId, name: 'Attachment integration customer' },
    });
    const ticket = await prisma.ticket.create({
      data: {
        organizationId,
        customerId: customer.id,
        title: 'Attachment lifecycle',
        description: 'Local integration fixture.',
      },
    });
    ticketId = ticket.id;
    const reply = await prisma.ticketReply.create({
      data: {
        organizationId,
        ticketId,
        authorUserId: userId,
        body: 'Please review the attached file.',
      },
    });
    replyId = reply.id;
  });

  afterAll(async () => {
    if (organizationId) await prisma.organization.deleteMany({ where: { id: organizationId } });
    if (userId) await prisma.user.deleteMany({ where: { id: userId } });
    if (app) await app.close();
  });

  it('scans, promotes, integrity-checks, and rejects files using live services', async () => {
    const cleanBytes = Buffer.from(
      '%PDF-1.7\nHelpFlow local attachment verification\n%%EOF',
      'ascii',
    );
    const clean = await attachments.upload(
      organizationId!,
      ticketId,
      replyId,
      userId!,
      OrganizationRole.ADMIN,
      {
        originalname: 'review.pdf',
        mimetype: 'application/pdf',
        size: cleanBytes.length,
        buffer: cleanBytes,
      } as Express.Multer.File,
    );
    expect(clean).toMatchObject({
      status: 'CLEAN',
      fileName: 'review.pdf',
      byteSize: cleanBytes.length,
    });
    const downloaded = await attachments.download(
      organizationId!,
      ticketId,
      clean.id,
      userId!,
      OrganizationRole.ADMIN,
    );
    expect(downloaded.bytes).toEqual(cleanBytes);

    const eicar = Buffer.from(
      'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*',
      'ascii',
    );
    await expect(
      attachments.upload(organizationId!, ticketId, replyId, userId!, OrganizationRole.ADMIN, {
        originalname: 'eicar.txt',
        mimetype: 'text/plain',
        size: eicar.length,
        buffer: eicar,
      } as Express.Multer.File),
    ).rejects.toBeInstanceOf(BadRequestException);
    const rejected = await prisma.ticketAttachment.findFirst({
      where: { organizationId, ticketId, fileName: 'eicar.txt' },
      select: { status: true, failureCode: true },
    });
    expect(rejected).toEqual({ status: 'REJECTED', failureCode: 'MALWARE_DETECTED' });
  });
});
