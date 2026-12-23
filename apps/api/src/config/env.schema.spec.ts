import { describe, expect, it } from 'vitest';
import { envSchema, validateEnv } from './env.schema.js';

const baseEnv = {
  DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
  APP_URL: 'http://localhost:3000',
};

describe('validateEnv', () => {
  describe('APP_URL', () => {
    it('requires an explicit web URL', () => {
      const result = envSchema.safeParse({
        DATABASE_URL: baseEnv.DATABASE_URL,
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ path: ['APP_URL'] }),
          ]),
        );
      }
    });

    it.each([
      'http://localhost:3000',
      'http://localhost:3000/',
      'https://hiveshelf.example',
      'https://hiveshelf.example/',
    ])('accepts the web origin %s in development', (appUrl) => {
      expect(validateEnv({ ...baseEnv, APP_URL: appUrl }).APP_URL).toBe(appUrl);
    });

    it('accepts HTTPS in production', () => {
      expect(
        validateEnv({
          ...baseEnv,
          NODE_ENV: 'production',
          APP_URL: 'https://hiveshelf.example',
        }).APP_URL,
      ).toBe('https://hiveshelf.example');
    });

    it('rejects HTTP in production with an APP_URL validation issue', () => {
      const result = envSchema.safeParse({
        ...baseEnv,
        NODE_ENV: 'production',
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              path: ['APP_URL'],
              message: 'APP_URL must use HTTPS in production',
            }),
          ]),
        );
      }
    });

    it.each([
      'ftp://hiveshelf.example',
      'javascript:alert(1)',
      'https://reader@hiveshelf.example',
      'https://reader:password@hiveshelf.example',
      'https://hiveshelf.example/books',
      'https://hiveshelf.example/?source=email',
      'https://hiveshelf.example/#section',
    ])('rejects a non-origin or non-HTTP(S) URL: %s', (appUrl) => {
      expect(() => validateEnv({ ...baseEnv, APP_URL: appUrl })).toThrow(
        'APP_URL',
      );
    });

    it.each(['development', 'production'] as const)(
      'reports malformed URLs as validation issues in %s without throwing a URL parsing error',
      (nodeEnv) => {
        for (const appUrl of ['', 'not-a-url', '/relative-path', 'https://']) {
          const result = envSchema.safeParse({
            ...baseEnv,
            NODE_ENV: nodeEnv,
            APP_URL: appUrl,
          });
          expect(result.success).toBe(false);
          if (!result.success) {
            expect(result.error.issues).toEqual(
              expect.arrayContaining([
                expect.objectContaining({ path: ['APP_URL'] }),
              ]),
            );
          }
        }
      },
    );
  });

  it('defaults to memory drivers without external credentials', () => {
    const env = validateEnv(baseEnv);

    expect(env.STORAGE_DRIVER).toBe('memory');
    expect(env.EMAIL_DRIVER).toBe('memory');
  });

  it('requires credentials when selecting S3', () => {
    expect(() =>
      validateEnv({
        ...baseEnv,
        STORAGE_DRIVER: 's3',
      }),
    ).toThrow('S3_ACCESS_KEY');
  });

  it('requires SMTP configuration when selecting SMTP', () => {
    expect(() =>
      validateEnv({
        ...baseEnv,
        EMAIL_DRIVER: 'smtp',
      }),
    ).toThrow('SMTP_HOST');
  });

  it.each([
    ['true', true],
    ['false', false],
  ])('parses path style %s as %s', (input, expected) => {
    const env = validateEnv({
      ...baseEnv,
      S3_FORCE_PATH_STYLE: input,
    });

    expect(env.S3_FORCE_PATH_STYLE).toBe(expected);
  });

  it.each(['BREVO_API_KEY', 'BREVO_SENDER_EMAIL'] as const)(
    'requires %s when selecting Brevo',
    (field) => {
      const config: Record<string, string> = {
        ...baseEnv,
        EMAIL_DRIVER: 'brevo',
        BREVO_API_KEY: 'test-key',
        BREVO_SENDER_EMAIL: 'sender@example.com',
      };

      delete config[field];

      expect(() => validateEnv(config)).toThrow(field);
    },
  );

  it('accepts Brevo configuration and defaults the sender name', () => {
    const env = validateEnv({
      ...baseEnv,
      EMAIL_DRIVER: 'brevo',
      BREVO_API_KEY: 'test-key',
      BREVO_SENDER_EMAIL: 'sender@example.com',
    });

    expect(env.EMAIL_DRIVER).toBe('brevo');
    expect(env.BREVO_SENDER_NAME).toBe('HiveShelf');
  });

  it('rejects an invalid Brevo sender email', () => {
    expect(() =>
      validateEnv({
        ...baseEnv,
        EMAIL_DRIVER: 'brevo',
        BREVO_API_KEY: 'test-key',
        BREVO_SENDER_EMAIL: 'invalid-email',
      }),
    ).toThrow('BREVO_SENDER_EMAIL');
  });
});
