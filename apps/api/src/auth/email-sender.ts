import { Injectable, OnModuleInit } from '@nestjs/common';
import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export abstract class EmailSender {
  abstract send(message: OutgoingEmail): Promise<void>;
}

@Injectable()
export class DevelopmentEmailSink extends EmailSender implements OnModuleInit {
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
    const directory = process.env.EMAIL_SINK_DIR
      ? resolve(process.env.EMAIL_SINK_DIR)
      : resolve(__dirname, '../../../../.local-emails');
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
}
