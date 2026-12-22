import { Injectable } from '@nestjs/common';
import type { ApiReadinessResponse, ServiceState } from '@helpflow/shared';
import { PrismaService } from '../database/prisma.service';
import { RedisService } from '../redis/redis.service';

@Injectable()
export class HealthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  live() {
    return {
      status: 'ok' as const,
      service: 'helpflow-api' as const,
      timestamp: new Date().toISOString(),
    };
  }

  async ready(): Promise<ApiReadinessResponse> {
    const [database, redis] = await Promise.all([
      this.check(() => this.prisma.$queryRaw`SELECT 1`),
      this.check(() => this.redis.ping()),
    ]);
    const ready = database === 'ok' && redis === 'ok';

    return {
      status: ready ? 'ready' : 'not_ready',
      service: 'helpflow-api',
      timestamp: new Date().toISOString(),
      checks: { database, redis },
    };
  }

  private async check(operation: () => Promise<unknown>): Promise<ServiceState> {
    try {
      await operation();
      return 'ok';
    } catch {
      return 'unavailable';
    }
  }
}
