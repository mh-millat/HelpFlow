import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DevelopmentEmailSink } from '../src/auth/email-sender';

const originalEnvironment = { node: process.env.NODE_ENV, directory: process.env.EMAIL_SINK_DIR };
let directory = '';

afterEach(async () => {
  if (originalEnvironment.node === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = originalEnvironment.node;
  if (originalEnvironment.directory === undefined) delete process.env.EMAIL_SINK_DIR;
  else process.env.EMAIL_SINK_DIR = originalEnvironment.directory;
  if (directory) await rm(directory, { recursive: true, force: true });
  directory = '';
});

describe('provider-independent development email sink', () => {
  it('writes messages to the explicitly configured local sink', async () => {
    directory = await mkdtemp(join(tmpdir(), 'helpflow-email-'));
    process.env.EMAIL_SINK_DIR = directory;
    process.env.NODE_ENV = 'test';
    const sink = new DevelopmentEmailSink();
    await sink.send({
      to: 'user@example.test',
      subject: 'Test',
      text: 'body',
      html: '<p>body</p>',
    });
    const files = await readdir(directory);
    expect(files).toHaveLength(1);
    const message = JSON.parse(await readFile(join(directory, files[0]!), 'utf8')) as {
      to: string;
      subject: string;
    };
    expect(message).toMatchObject({ to: 'user@example.test', subject: 'Test' });
  });

  it('refuses to send through the development sink in production', async () => {
    process.env.NODE_ENV = 'production';
    await expect(
      new DevelopmentEmailSink().send({
        to: 'user@example.test',
        subject: 'Test',
        text: '',
        html: '',
      }),
    ).rejects.toThrow(/not permitted in production/);
  });

  it('lists only messages for the requested recipient and extracts action links', async () => {
    directory = await mkdtemp(join(tmpdir(), 'helpflow-email-'));
    process.env.EMAIL_SINK_DIR = directory;
    process.env.NODE_ENV = 'test';
    const sink = new DevelopmentEmailSink();
    await sink.send({
      to: 'alice@example.test',
      subject: 'Verify your HelpFlow email',
      text: 'Verify your email by opening: http://localhost:3000/verify-email#email=alice%40example.test&token=abc',
      html: '<p>Verify</p>',
    });
    await sink.send({
      to: 'bob@example.test',
      subject: 'Verify your HelpFlow email',
      text: 'Verify your email by opening: http://localhost:3000/verify-email#email=bob%40example.test&token=secret-bob',
      html: '<p>Verify</p>',
    });
    const aliceEmails = await sink.listForRecipient('ALICE@example.test');
    expect(aliceEmails).toHaveLength(1);
    expect(aliceEmails[0]).toMatchObject({
      to: 'alice@example.test',
      subject: 'Verify your HelpFlow email',
      actionUrl: 'http://localhost:3000/verify-email#email=alice%40example.test&token=abc',
    });

    process.env.NODE_ENV = 'production';
    await expect(sink.listForRecipient('alice@example.test')).rejects.toThrow(
      /not permitted in production/,
    );
  });
});
