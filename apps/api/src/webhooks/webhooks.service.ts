import {
  BadRequestException,
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { isIP } from 'node:net';
import { lookup } from 'node:dns/promises';
import { request as httpsRequest } from 'node:https';
import { PrismaService } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';

const MAX_ATTEMPTS = 5;
function encryptionKey() {
  const value = process.env.WEBHOOK_ENCRYPTION_KEY;
  if (!value || !/^[0-9a-f]{64}$/i.test(value))
    throw new ServiceUnavailableException('Webhook signing key storage is not configured.');
  return Buffer.from(value, 'hex');
}
function encrypt(secret: string) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), nonce);
  const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return { secretCipher: ciphertext, secretNonce: nonce, secretTag: cipher.getAuthTag() };
}
function decrypt(row: {
  secretCipher: Uint8Array;
  secretNonce: Uint8Array;
  secretTag: Uint8Array;
}) {
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), row.secretNonce);
  decipher.setAuthTag(row.secretTag);
  return Buffer.concat([decipher.update(row.secretCipher), decipher.final()]).toString('utf8');
}
export function webhookSignature(secret: string, timestamp: string, body: string) {
  return createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}
export function verifyWebhookSignature(
  secret: string,
  timestamp: string,
  body: string,
  signature: string,
  now = Date.now(),
) {
  const parsed = Number(timestamp);
  if (
    !Number.isInteger(parsed) ||
    Math.abs(now - parsed * 1000) > 300_000 ||
    !/^[0-9a-f]{64}$/i.test(signature)
  )
    return false;
  const expected = Buffer.from(webhookSignature(secret, timestamp, body), 'hex');
  const supplied = Buffer.from(signature, 'hex');
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}
export function validateWebhookUrl(input: string) {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new BadRequestException('Webhook endpoint URL is invalid.');
  }
  const host = url.hostname.toLowerCase();
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    isIP(host)
  )
    throw new BadRequestException('Webhook endpoints must use HTTPS and a public hostname.');
  return url.toString();
}
function isPrivateAddress(value: string) {
  const normalized = value.toLowerCase();
  if (normalized.includes(':'))
    return (
      normalized === '::1' ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb') ||
      normalized.startsWith('::ffff:127.') ||
      normalized.startsWith('::ffff:10.') ||
      normalized.startsWith('::ffff:192.168.')
    );
  const parts = normalized.split('.').map(Number);
  return (
    parts.length === 4 &&
    (parts[0] === 0 ||
      parts[0] === 10 ||
      parts[0] === 127 ||
      (parts[0] === 169 && parts[1] === 254) ||
      (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
      (parts[0] === 192 && parts[1] === 168) ||
      (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127))
  );
}
async function postWebhook(input: string, body: string, headers: Record<string, string>) {
  const url = new URL(validateWebhookUrl(input));
  const addresses = await lookup(url.hostname, { all: true, verbatim: true });
  if (!addresses.length || addresses.some((entry) => isPrivateAddress(entry.address)))
    throw new Error('blocked_destination');
  const chosen = addresses[0];
  return new Promise<number>((resolve, reject) => {
    const request = httpsRequest(
      url,
      {
        method: 'POST',
        headers: { ...headers, 'content-length': Buffer.byteLength(body) },
        timeout: 8_000,
        lookup: (_hostname, _options, callback) => callback(null, chosen.address, chosen.family),
      },
      (response) => {
        response.resume();
        response.on('end', () => resolve(response.statusCode ?? 0));
      },
    );
    request.on('timeout', () => request.destroy(new Error('timeout')));
    request.on('error', reject);
    request.end(body);
  });
}

@Injectable()
export class WebhooksService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  constructor(private readonly prisma: PrismaService) {}
  onModuleInit() {
    this.timer = setInterval(() => void this.drain().catch(() => undefined), 10_000);
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async create(organizationId: string, name: string, endpointUrl: string, events: string[]) {
    const secret = `whsec_${randomBytes(32).toString('base64url')}`;
    const encrypted = encrypt(secret);
    const subscription = await this.prisma.webhookSubscription.create({
      data: {
        organizationId,
        name: name.trim(),
        endpointUrl: validateWebhookUrl(endpointUrl),
        events,
        ...encrypted,
      },
      select: {
        id: true,
        name: true,
        endpointUrl: true,
        events: true,
        active: true,
        createdAt: true,
      },
    });
    return { subscription, signingSecret: secret };
  }
  list(organizationId: string) {
    return this.prisma.webhookSubscription.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        endpointUrl: true,
        events: true,
        active: true,
        createdAt: true,
      },
    });
  }
  deliveries(organizationId: string, subscriptionId: string) {
    return this.prisma.webhookDelivery.findMany({
      where: { organizationId, subscriptionId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { attempts: { orderBy: { attempt: 'desc' } } },
    });
  }
  async remove(organizationId: string, id: string) {
    const result = await this.prisma.webhookSubscription.updateMany({
      where: { id, organizationId, active: true },
      data: { active: false },
    });
    if (result.count !== 1)
      throw new BadRequestException('Webhook subscription not found or already disabled.');
    return { disabled: true };
  }
  async enqueueFromTransaction(
    tx: Prisma.TransactionClient,
    organizationId: string,
    eventName: string,
    eventKey: string,
    payload: Prisma.InputJsonValue,
  ) {
    const subscriptions = await tx.webhookSubscription.findMany({
      where: { organizationId, active: true, events: { has: eventName } },
      select: { id: true },
    });
    if (!subscriptions.length) return { queued: 0 };
    const result = await tx.webhookDelivery.createMany({
      data: subscriptions.map((subscription) => ({
        organizationId,
        subscriptionId: subscription.id,
        eventName,
        eventKey,
        payload,
      })),
      skipDuplicates: true,
    });
    return { queued: result.count };
  }
  async dispatch(
    organizationId: string,
    eventName: string,
    eventKey: string,
    payload: Prisma.InputJsonValue,
  ) {
    return this.prisma.$transaction((tx) =>
      this.enqueueFromTransaction(tx, organizationId, eventName, eventKey, payload),
    );
  }

  private async drain() {
    await this.recoverStale();
    const candidates = await this.prisma.webhookDelivery.findMany({
      where: { status: 'PENDING', nextAttemptAt: { lte: new Date() } },
      orderBy: { nextAttemptAt: 'asc' },
      take: 20,
      select: { id: true, organizationId: true },
    });
    for (const candidate of candidates) await this.deliver(candidate.id, candidate.organizationId);
  }
  private async recoverStale() {
    const cutoff = new Date(Date.now() - 60_000);
    await this.prisma.webhookDelivery.updateMany({
      where: { status: 'SENDING', updatedAt: { lt: cutoff }, attempt: { lt: MAX_ATTEMPTS } },
      data: { status: 'PENDING', failureCode: 'worker_interrupted' },
    });
    await this.prisma.webhookDelivery.updateMany({
      where: { status: 'SENDING', updatedAt: { lt: cutoff }, attempt: { gte: MAX_ATTEMPTS } },
      data: { status: 'FAILED', failureCode: 'attempts_exhausted' },
    });
  }
  private async deliver(id: string, organizationId: string) {
    const claim = await this.prisma.webhookDelivery.updateMany({
      where: {
        id,
        organizationId,
        status: 'PENDING',
        nextAttemptAt: { lte: new Date() },
        attempt: { lt: MAX_ATTEMPTS },
      },
      data: { status: 'SENDING', attempt: { increment: 1 } },
    });
    if (!claim.count) return;
    const delivery = await this.prisma.webhookDelivery.findFirst({
      where: { id, organizationId },
      include: { subscription: true },
    });
    if (!delivery) return;
    const attempt = delivery.attempt;
    const record = await this.prisma.webhookDeliveryAttempt.create({
      data: { organizationId, deliveryId: id, attempt },
    });
    let statusCode: number | null = null;
    let failureCode: string | null = null;
    try {
      const body = JSON.stringify({
        id: delivery.eventKey,
        event: delivery.eventName,
        createdAt: delivery.createdAt.toISOString(),
        data: delivery.payload,
      });
      const timestamp = String(Math.floor(Date.now() / 1000));
      const signature = webhookSignature(decrypt(delivery.subscription), timestamp, body);
      statusCode = await postWebhook(delivery.subscription.endpointUrl, body, {
        'content-type': 'application/json',
        'user-agent': 'HelpFlow-Webhooks/1.0',
        'x-helpflow-timestamp': timestamp,
        'x-helpflow-signature': `sha256=${signature}`,
        'x-helpflow-event': delivery.eventName,
        'x-helpflow-delivery': delivery.eventKey,
      });
      if (statusCode < 200 || statusCode >= 300)
        failureCode =
          statusCode >= 300 && statusCode < 400 ? 'redirect_rejected' : `http_${statusCode}`;
    } catch (error) {
      failureCode =
        error instanceof Error && error.message === 'blocked_destination'
          ? 'blocked_destination'
          : error instanceof Error && error.message === 'timeout'
            ? 'timeout'
            : 'network_error';
    }
    const succeeded = statusCode !== null && statusCode >= 200 && statusCode < 300;
    const nextAttemptAt = new Date(Date.now() + Math.min(900, 2 ** attempt) * 1000);
    await this.prisma.$transaction([
      this.prisma.webhookDeliveryAttempt.update({
        where: { id: record.id },
        data: { completedAt: new Date(), responseCode: statusCode, failureCode },
      }),
      this.prisma.webhookDelivery.update({
        where: { id },
        data: {
          status: succeeded ? 'DELIVERED' : attempt >= MAX_ATTEMPTS ? 'FAILED' : 'PENDING',
          deliveredAt: succeeded ? new Date() : null,
          responseCode: statusCode,
          failureCode,
          nextAttemptAt,
        },
      }),
    ]);
  }
}
