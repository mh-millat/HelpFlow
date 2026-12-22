import { Injectable, OnModuleInit } from '@nestjs/common';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface StoredDevelopmentEmail {
  id: string;
  to: string;
  subject: string;
  text: string;
  actionUrl: string | null;
  createdAt: string;
}

function escapeEmailHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] ??
      character,
  );
}

export function renderBrandedEmailHtml(input: {
  title: string;
  paragraphs: string[];
  ctaLabel: string;
  ctaUrl: string;
  footerNote?: string;
}): string {
  const safeTitle = escapeEmailHtml(input.title);
  const safeCtaLabel = escapeEmailHtml(input.ctaLabel);
  const safeCtaUrl = escapeEmailHtml(input.ctaUrl);
  const bodyHtml = input.paragraphs
    .map(
      (paragraph) =>
        `<p style="margin:0 0 14px;color:#334155;font-size:15px;line-height:1.6;">${escapeEmailHtml(paragraph)}</p>`,
    )
    .join('');
  const footerHtml = input.footerNote
    ? `<p style="margin:18px 0 0;color:#64748b;font-size:13px;line-height:1.5;">${escapeEmailHtml(input.footerNote)}</p>`
    : '';
  return [
    '<!doctype html>',
    '<html lang="en"><body style="margin:0;padding:24px;background:#f5f6fb;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;">',
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">',
    '<tr><td style="background:#24203b;padding:18px 24px;color:#ffffff;font-size:18px;font-weight:700;">HelpFlow</td></tr>',
    `<tr><td style="padding:24px;"><h1 style="margin:0 0 14px;color:#152033;font-size:20px;line-height:1.3;">${safeTitle}</h1>${bodyHtml}`,
    `<p style="margin:20px 0;"><a href="${safeCtaUrl}" style="display:inline-block;background:#5739b7;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 20px;border-radius:10px;">${safeCtaLabel}</a></p>`,
    `<p style="margin:0;color:#64748b;font-size:12px;word-break:break-all;">If the button does not work, open: ${safeCtaUrl}</p>${footerHtml}</td></tr>`,
    '</table></body></html>',
  ].join('');
}

export abstract class EmailSender {
  abstract send(message: OutgoingEmail): Promise<void>;
}

@Injectable()
export class DevelopmentEmailSink extends EmailSender implements OnModuleInit {
  private sinkDirectory(): string {
    return process.env.EMAIL_SINK_DIR
      ? resolve(process.env.EMAIL_SINK_DIR)
      : resolve(__dirname, '../../../../.local-emails');
  }

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(
        'The development email sink is not permitted in production. Configure an approved provider.',
      );
    }
  }

  async send(message: OutgoingEmail): Promise<void> {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(
        'The development email sink is not permitted in production. Configure an approved provider.',
      );
    }
    const directory = this.sinkDirectory();
    await mkdir(directory, { recursive: true });
    const file = resolve(directory, `${Date.now()}-${randomUUID()}.json`);
    await writeFile(
      file,
      JSON.stringify({ ...message, createdAt: new Date().toISOString() }, null, 2),
      {
        encoding: 'utf8',
        mode: 0o600,
        flag: 'wx',
      },
    );
  }

  async listForRecipient(recipientEmail: string): Promise<StoredDevelopmentEmail[]> {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('The development email sink is not permitted in production.');
    }
    const normalizedRecipient = recipientEmail.trim().toLowerCase();
    const directory = this.sinkDirectory();
    let entries: string[];
    try {
      entries = await readdir(directory);
    } catch {
      return [];
    }
    const messages: StoredDevelopmentEmail[] = [];
    for (const entry of entries) {
      if (!entry.endsWith('.json')) continue;
      try {
        const raw = await readFile(resolve(directory, entry), 'utf8');
        const parsed = JSON.parse(raw) as Partial<OutgoingEmail> & { createdAt?: string };
        if (
          typeof parsed.to !== 'string' ||
          parsed.to.trim().toLowerCase() !== normalizedRecipient ||
          typeof parsed.subject !== 'string' ||
          typeof parsed.text !== 'string'
        ) {
          continue;
        }
        const match = /https?:\/\/[^\s<>"']+/.exec(parsed.text);
        messages.push({
          id: entry,
          to: parsed.to,
          subject: parsed.subject,
          text: parsed.text,
          actionUrl: match ? match[0] : null,
          createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : '',
        });
      } catch {
        continue;
      }
    }
    return messages.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 20);
  }
}
