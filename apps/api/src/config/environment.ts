import { z } from 'zod';

const environmentSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
    WEB_ORIGIN: z.url().default('http://localhost:3000'),
    DATABASE_URL: z
      .url()
      .refine((value) => value.startsWith('postgresql://') || value.startsWith('postgres://'), {
        message: 'DATABASE_URL must use the PostgreSQL protocol',
      }),
    REDIS_URL: z
      .url()
      .refine((value) => value.startsWith('redis://') || value.startsWith('rediss://'), {
        message: 'REDIS_URL must use the Redis protocol',
      }),
    EMAIL_SINK_DIR: z.string().min(1).optional(),
    S3_ENDPOINT: z.url().optional(),
    S3_REGION: z.string().min(1).optional(),
    S3_BUCKET: z.string().min(1).optional(),
    S3_ACCESS_KEY_ID: z.string().min(1).optional(),
    S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
    MALWARE_SCANNER_PROVIDER: z.enum(['clamav']).optional(),
    MALWARE_SCANNER_HOST: z.string().min(1).optional(),
    MALWARE_SCANNER_PORT: z.coerce.number().int().min(1).max(65535).optional(),
    AI_PROVIDER: z.string().min(1).optional(),
    AI_API_BASE_URL: z.url().optional(),
    AI_API_KEY: z.string().min(1).optional(),
    AI_CHAT_MODEL: z.string().min(1).optional(),
    AI_EMBEDDING_MODEL: z.string().min(1).optional(),
    AI_PROVIDER_APPROVED: z.enum(['true', 'false']).default('false'),
    AI_CUSTOMER_DATA_APPROVED: z.enum(['true', 'false']).default('false'),
    AI_SESSION_RETENTION_DAYS: z.coerce.number().int().min(1).optional(),
    AI_USAGE_RETENTION_DAYS: z.coerce.number().int().min(1).optional(),
    WEBHOOK_ENCRYPTION_KEY: z
      .string()
      .regex(/^[0-9a-fA-F]{64}$/)
      .optional(),
    MFA_ENCRYPTION_KEY: z
      .string()
      .regex(/^[0-9a-fA-F]{64}$/)
      .optional(),
    OIDC_ENCRYPTION_KEY: z
      .string()
      .regex(/^[0-9a-fA-F]{64}$/)
      .optional(),
    OIDC_CALLBACK_URL: z.url().optional(),
    OIDC_ISSUER_ALLOWLIST: z.string().optional(),
  })
  .superRefine((value, context) => {
    const storageValues = [
      value.S3_ENDPOINT,
      value.S3_REGION,
      value.S3_BUCKET,
      value.S3_ACCESS_KEY_ID,
      value.S3_SECRET_ACCESS_KEY,
    ];
    if (storageValues.some(Boolean) && storageValues.some((entry) => !entry)) {
      context.addIssue({
        code: 'custom',
        path: ['S3_ENDPOINT'],
        message: 'S3-compatible storage settings must be supplied together',
      });
    }
    if (value.S3_ENDPOINT && !/^https?:\/\//.test(value.S3_ENDPOINT)) {
      context.addIssue({
        code: 'custom',
        path: ['S3_ENDPOINT'],
        message: 'S3_ENDPOINT must use HTTP or HTTPS',
      });
    }
    const malwareValues = [value.MALWARE_SCANNER_PROVIDER, value.MALWARE_SCANNER_HOST];
    if (malwareValues.some(Boolean) && malwareValues.some((entry) => !entry)) {
      context.addIssue({
        code: 'custom',
        path: ['MALWARE_SCANNER_HOST'],
        message: 'Malware scanner provider and host must be supplied together',
      });
    }
    const aiValues = [
      value.AI_PROVIDER,
      value.AI_API_BASE_URL,
      value.AI_API_KEY,
      value.AI_CHAT_MODEL,
      value.AI_EMBEDDING_MODEL,
    ];
    if (aiValues.some(Boolean) && aiValues.some((entry) => !entry)) {
      context.addIssue({
        code: 'custom',
        path: ['AI_PROVIDER'],
        message: 'AI provider settings must be supplied together',
      });
    }
    if (
      value.NODE_ENV === 'production' &&
      value.AI_API_BASE_URL &&
      !value.AI_API_BASE_URL.startsWith('https://')
    ) {
      context.addIssue({
        code: 'custom',
        path: ['AI_API_BASE_URL'],
        message: 'AI provider API must use HTTPS in production',
      });
    }
    if (
      value.NODE_ENV === 'production' &&
      value.OIDC_CALLBACK_URL &&
      !value.OIDC_CALLBACK_URL.startsWith('https://')
    ) {
      context.addIssue({
        code: 'custom',
        path: ['OIDC_CALLBACK_URL'],
        message: 'OIDC_CALLBACK_URL must use HTTPS in production',
      });
    }
  });

export type ApiEnvironment = z.infer<typeof environmentSchema>;

export function parseApiEnvironment(input: NodeJS.ProcessEnv): ApiEnvironment {
  const result = environmentSchema.safeParse(input);
  if (!result.success) {
    const fields = result.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Invalid API environment configuration: ${fields}`);
  }
  return result.data;
}
