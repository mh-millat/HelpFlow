import { describe, expect, it } from 'vitest';
import { parseApiEnvironment } from '../src/config/environment';

describe('API environment validation', () => {
  it('accepts valid PostgreSQL, Redis, and CORS settings', () => {
    const environment = parseApiEnvironment({
      NODE_ENV: 'test',
      API_PORT: '4100',
      WEB_ORIGIN: 'http://localhost:3000',
      DATABASE_URL: 'postgresql://user:password@localhost:5432/helpflow',
      REDIS_URL: 'redis://localhost:6379',
    });
    expect(environment.API_PORT).toBe(4100);
  });

  it('accepts the local email sink directory setting', () => {
    const environment = parseApiEnvironment({
      DATABASE_URL: 'postgresql://user:password@localhost:5432/helpflow',
      REDIS_URL: 'redis://localhost:6379',
      EMAIL_SINK_DIR: '../../.local-emails',
    });
    expect(environment.EMAIL_SINK_DIR).toBe('../../.local-emails');
  });

  it('rejects missing required service configuration without printing values', () => {
    expect(() => parseApiEnvironment({})).toThrow('DATABASE_URL, REDIS_URL');
  });

  it('requires S3-compatible storage settings to be complete when configured', () => {
    expect(() =>
      parseApiEnvironment({
        DATABASE_URL: 'postgresql://user:password@localhost:5432/helpflow',
        REDIS_URL: 'redis://localhost:6379',
        S3_BUCKET: 'knowledge',
      }),
    ).toThrow('S3_ENDPOINT');
  });

  it('requires AI provider settings to be complete when supplied', () => {
    expect(() =>
      parseApiEnvironment({
        DATABASE_URL: 'postgresql://user:password@localhost:5432/helpflow',
        REDIS_URL: 'redis://localhost:6379',
        AI_API_KEY: 'server-only',
      }),
    ).toThrow('AI_PROVIDER');
  });
});
