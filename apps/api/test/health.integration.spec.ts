import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getApiHealth, getApiReadiness } from '@helpflow/shared';

describe('HelpFlow API health integration', () => {
  let app: import('@nestjs/common').INestApplication;
  let baseUrl: string;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.WEB_ORIGIN = 'http://localhost:3000';
    process.env.DATABASE_URL =
      'postgresql://helpflow:helpflow_dev_only@127.0.0.1:15432/helpflow?schema=public';
    process.env.REDIS_URL = 'redis://127.0.0.1:6379';

    const [
      { NestFactory },
      { AppModule },
      { configureApplication },
      { parseApiEnvironment },
      { PrismaService },
    ] = await Promise.all([
      import('@nestjs/core'),
      import('../src/app.module'),
      import('../src/configure-application'),
      import('../src/config/environment'),
      import('../src/database/prisma.service'),
    ]);

    const environment = parseApiEnvironment(process.env);
    app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
    configureApplication(app, environment, app.get(PrismaService));
    await app.listen(0, '127.0.0.1');
    const address = app.getHttpServer().address();
    if (!address || typeof address === 'string')
      throw new Error('Test API did not bind a TCP port.');
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('serves a real health response consumed by the shared frontend API client', async () => {
    const health = await getApiHealth(baseUrl);
    expect(health).toMatchObject({ status: 'ok', service: 'helpflow-api' });
    expect(Number.isNaN(Date.parse(health.timestamp))).toBe(false);
  });

  it('returns a structured readiness response without exposing dependency errors', async () => {
    const body = await getApiReadiness(baseUrl);
    expect(body.service).toBe('helpflow-api');
    expect(['ready', 'not_ready']).toContain(body.status);
    expect(['ok', 'unavailable']).toContain(body.checks.database);
    expect(['ok', 'unavailable']).toContain(body.checks.redis);
    expect(JSON.stringify(body)).not.toMatch(/password|ECONNREFUSED|postgresql:\/\//i);
  });
});
