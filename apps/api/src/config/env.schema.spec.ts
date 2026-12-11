import { describe, expect, it } from 'vitest';
import { validateEnv } from './env.schema.js';

const baseEnv = {
  DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
};

describe('validateEnv', () => {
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
