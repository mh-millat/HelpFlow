import { Injectable, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly client = new Redis(process.env.REDIS_URL!, {
    connectTimeout: 2_000,
    maxRetriesPerRequest: 1,
    retryStrategy: () => null,
  });

  async ping(): Promise<void> {
    await this.client.ping();
  }

  async setExpiring(key: string, value: string, seconds: number): Promise<void> {
    await this.client.set(`hf:${key}`, value, 'EX', seconds);
  }

  async getValue(key: string): Promise<string | null> {
    return this.client.get(`hf:${key}`);
  }

  async deleteValue(key: string): Promise<void> {
    await this.client.del(`hf:${key}`);
  }

  async consumeRateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
    const result = await this.client.eval(
      "local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]); end; return n",
      1,
      `hf:rate:${key}`,
      String(windowSeconds),
    );
    return Number(result) <= limit;
  }

  async setPresence(organizationId: string, userId: string, state: 'online' | 'away') {
    await this.client.set(`hf:presence:${organizationId}:${userId}`, state, 'EX', 90);
  }

  async getPresence(organizationId: string, userIds: string[]) {
    if (!userIds.length) return [] as Array<{ userId: string; state: string | null }>;
    const values = await this.client.mget(
      ...userIds.map((userId) => `hf:presence:${organizationId}:${userId}`),
    );
    return userIds.map((userId, index) => ({ userId, state: values[index] }));
  }

  async setTyping(organizationId: string, ticketId: string, userId: string, typing: boolean) {
    const key = `hf:typing:${organizationId}:${ticketId}:${userId}`;
    if (typing) await this.client.set(key, '1', 'EX', 10);
    else await this.client.del(key);
  }

  async getTyping(organizationId: string, ticketId: string, userIds: string[]) {
    if (!userIds.length) return [] as string[];
    const values = await this.client.mget(
      ...userIds.map((userId) => `hf:typing:${organizationId}:${ticketId}:${userId}`),
    );
    return userIds.filter((_, index) => values[index] === '1');
  }

  async acquireTicketLock(organizationId: string, ticketId: string, userId: string) {
    const key = `hf:ticket-lock:${organizationId}:${ticketId}`;
    const result = await this.client.set(key, userId, 'EX', 30, 'NX');
    const holder = result === 'OK' ? userId : await this.client.get(key);
    return { acquired: holder === userId, holder, expiresInSeconds: holder ? 30 : 0 };
  }

  async releaseTicketLock(organizationId: string, ticketId: string, userId: string) {
    return (
      Number(
        await this.client.eval(
          "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end",
          1,
          `hf:ticket-lock:${organizationId}:${ticketId}`,
          userId,
        ),
      ) > 0
    );
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client.status === 'ready') await this.client.quit();
    else this.client.disconnect();
  }
}
