import { createServer, type Server } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { ServiceUnavailableException } from '@nestjs/common';
import { ClamAvScanner } from '../src/tickets/malware-scanner';
import {
  validateTicketAttachment,
  MAX_ATTACHMENT_FILE_BYTES,
} from '../src/tickets/ticket-attachments.service';

const original = {
  provider: process.env.MALWARE_SCANNER_PROVIDER,
  host: process.env.MALWARE_SCANNER_HOST,
  port: process.env.MALWARE_SCANNER_PORT,
};
const servers: Server[] = [];

afterEach(async () => {
  for (const server of servers.splice(0))
    await new Promise<void>((resolve) => server.close(() => resolve()));
  for (const [key, value] of Object.entries({
    MALWARE_SCANNER_PROVIDER: original.provider,
    MALWARE_SCANNER_HOST: original.host,
    MALWARE_SCANNER_PORT: original.port,
  })) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

async function scannerServer(verdict: string) {
  const server = createServer((socket) => {
    socket.on('data', () => undefined);
    socket.on('end', () => socket.end(Buffer.from(`${verdict}\0`)));
  });
  servers.push(server);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('Test scanner did not bind a TCP port.');
  process.env.MALWARE_SCANNER_PROVIDER = 'clamav';
  process.env.MALWARE_SCANNER_HOST = '127.0.0.1';
  process.env.MALWARE_SCANNER_PORT = String(address.port);
}

describe('ticket attachment validation and malware scanner', () => {
  it('validates PDF MIME, extension, and signature and rejects a mismatched signature', () => {
    expect(
      validateTicketAttachment('case.pdf', 'application/pdf', Buffer.from('%PDF-1.7\n')),
    ).toMatchObject({
      fileName: 'case.pdf',
      mediaType: 'application/pdf',
    });
    expect(() =>
      validateTicketAttachment('case.pdf', 'application/pdf', Buffer.from('plain text')),
    ).toThrow('Attachment contents do not match the declared file type.');
  });

  it('accepts valid UTF-8 TXT but rejects binary or non-UTF-8 text', () => {
    expect(
      validateTicketAttachment('issue.txt', 'text/plain', Buffer.from('résumé')),
    ).toMatchObject({
      mediaType: 'text/plain',
    });
    expect(() =>
      validateTicketAttachment('issue.txt', 'text/plain', Buffer.from([0xff, 0xfe, 0x00])),
    ).toThrow();
  });

  it('enforces the 10 MiB single-file limit', () => {
    const bytes = Buffer.alloc(MAX_ATTACHMENT_FILE_BYTES + 1);
    bytes.write('%PDF-', 0, 'ascii');
    expect(() => validateTicketAttachment('large.pdf', 'application/pdf', bytes)).toThrow(
      'Each attachment must be between 1 byte and 10 MiB.',
    );
  });

  it('fails closed when no scanner has been configured', async () => {
    delete process.env.MALWARE_SCANNER_PROVIDER;
    delete process.env.MALWARE_SCANNER_HOST;
    await expect(new ClamAvScanner().scan(Buffer.from('%PDF-'))).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('uses the configurable ClamAV INSTREAM protocol and accepts only a clean verdict', async () => {
    await scannerServer('stream: OK');
    await expect(new ClamAvScanner().scan(Buffer.from('%PDF-1.7'))).resolves.toBe('CLEAN');
  });

  it('blocks a file when the scanner reports malware', async () => {
    await scannerServer('stream: Eicar-Test-Signature FOUND');
    await expect(new ClamAvScanner().scan(Buffer.from('infected'))).resolves.toBe('INFECTED');
  });
});
