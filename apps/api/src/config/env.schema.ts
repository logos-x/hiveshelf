import { z } from 'zod';

export const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    DATABASE_URL: z
      .url()
      .refine(
        (value) =>
          ['postgres:', 'postgresql:'].includes(new URL(value).protocol),
        'DATABASE_URL must be use postgres:// or postgresql://',
      ),
    DATABASE_SSL_CA_FILE: z.string().min(1).optional(),
    WEB_ORIGIN: z.string().default('http://localhost:3000'),
    APP_URL: z.url().refine((value) => {
      if (!URL.canParse(value)) return false;

      const url = new URL(value);

      return (
        ['http:', 'https:'].includes(url.protocol) &&
        url.username === '' &&
        url.password === '' &&
        url.pathname === '/' &&
        url.search === '' &&
        url.hash === ''
      );
    }, 'APP_URL must be an HTTP(S) origin without credentials, path, query or fragment'),
    PROXY_IP_DIAGNOSTICS: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    AUTH_SPIKE_ENABLED: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    AUTH_SPIKE_COOKIE_DOMAIN: z.literal('hiveshelf.test').optional(),
    STORAGE_DRIVER: z.enum(['memory', 's3']).default('memory'),
    S3_ENDPOINT: z.url().optional(),
    S3_REGION: z.string().min(1).default('us-east-1'),
    S3_BUCKET: z.string().min(1).optional(),
    S3_ACCESS_KEY: z.string().min(1).optional(),
    S3_SECRET_KEY: z.string().min(1).optional(),
    S3_FORCE_PATH_STYLE: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),

    EMAIL_DRIVER: z.enum(['memory', 'smtp', 'brevo']).default('memory'),
    SMTP_HOST: z.string().min(1).optional(),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
    MAIL_FROM: z.string().min(1).optional(),
    BREVO_API_KEY: z.string().min(1).optional(),
    BREVO_SENDER_EMAIL: z.email().optional(),
    BREVO_SENDER_NAME: z.string().min(1).default('HiveShelf'),
  })
  .superRefine((env, ctx) => {
    if (
      env.NODE_ENV === 'production' &&
      URL.canParse(env.APP_URL) &&
      new URL(env.APP_URL).protocol !== 'https:'
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['APP_URL'],
        message: 'APP_URL must use HTTPS in production',
      });
    }

    if (env.NODE_ENV === 'production' && env.AUTH_SPIKE_ENABLED) {
      ctx.addIssue({
        code: 'custom',
        path: ['AUTH_SPIKE_ENABLED'],
        message: 'Auth spike must not be enabled in production',
      });
    }

    if (env.STORAGE_DRIVER === 's3') {
      const requiredFields = [
        'S3_BUCKET',
        'S3_ACCESS_KEY',
        'S3_SECRET_KEY',
      ] as const;

      for (const field of requiredFields) {
        if (!env[field]) {
          ctx.addIssue({
            code: 'custom',
            path: [field],
            message: `${field} is required when STORAGE_DRIVER=s3`,
          });
        }
      }
    }

    if (env.EMAIL_DRIVER === 'smtp') {
      const requiredFields = ['SMTP_HOST', 'MAIL_FROM'] as const;

      for (const field of requiredFields) {
        if (!env[field]) {
          ctx.addIssue({
            code: 'custom',
            path: [field],
            message: `${field} is required when EMAIL_DRIVER=smtp`,
          });
        }
      }
    }

    if (env.EMAIL_DRIVER === 'brevo') {
      const requiredFields = ['BREVO_API_KEY', 'BREVO_SENDER_EMAIL'] as const;

      for (const field of requiredFields) {
        if (!env[field]) {
          ctx.addIssue({
            code: 'custom',
            path: [field],
            message: `${field} is required when EMAIL_DRIVER=brevo`,
          });
        }
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const lines = result.error.issues.map(
      (i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`,
    );
    throw new Error(`Invalid environment variables:\n${lines.join('\n')}`);
  }
  return result.data;
}
