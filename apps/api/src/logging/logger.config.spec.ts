import { buildLoggerParams } from './logger.config.js';
import pino from 'pino';
import { expect } from 'vitest';

function captureLog(data: Record<string, unknown>): unknown {
  const options = buildLoggerParams({
    isProd: true,
    level: 'info',
  }).pinoHttp;

  if (!options || Array.isArray(options) || 'write' in options) {
    throw new Error('Expected pinoHttp options object');
  }

  let output = '';

  const logger = pino(options, {
    write(chunk: string) {
      output += chunk;
    },
  });

  logger.info(data);

  return JSON.parse(output) as unknown;
}

describe('logger.config - redaction', () => {
  it('hide authorization information in headers', () => {
    const log = captureLog({
      req: {
        headers: {
          authorization: 'Bearer fake-access-token',
          cookie: 'session=fake-session',
        },
      },
      res: {
        headers: {
          'set-cookie': ['session=fake-set-cookie'],
        },
      },
    });

    expect(log).toMatchObject({
      req: {
        headers: {
          authorization: '[REDACTED]',
          cookie: '[REDACTED]',
        },
      },
      res: {
        headers: {
          'set-cookie': '[REDACTED]',
        },
      },
    });
  });

  it('hide secret in root, payload and request body', () => {
    const log = captureLog({
      password: 'fake-root-password',
      payload: {
        token: 'fake-token',
      },
      req: {
        body: {
          password: 'fake-root-password',
        },
      },
    });

    expect(log).toMatchObject({
      password: '[REDACTED]',
      payload: {
        token: '[REDACTED]',
      },
      req: {
        body: {
          password: '[REDACTED]',
        },
      },
    });
  });

  it('keep the statusCode and requestId intact when hiding the secret', () => {
    const log = captureLog({
      password: 'fake-password',
      statusCode: 401,
      requestId: 'req-123456',
    });

    expect(log).toMatchObject({
      password: '[REDACTED]',
      statusCode: 401,
      requestId: 'req-123456',
    });
  });
});

it.each([
  'password',
  'currentPassword',
  'newPassword',
  'confirmPassword',
  'passwordConfirmation',
  'newPasswordConfirmation',
  'token',
  'authToken',
  'accessToken',
  'refreshToken',
  'idToken',
  'resetToken',
  'passwordResetToken',
  'verificationToken',
  'emailVerificationToken',
  'access_token',
  'refresh_token',
  'id_token',
  'reset_token',
])('redacts %s across supported log locations', (field) => {
  const secret = `fake-${field}-secret`;

  const log = captureLog({
    [field]: secret,
    payload: {
      [field]: secret,
    },
    req: {
      body: {
        [field]: secret,
        credentials: {
          [field]: secret,
        },
      },
      query: {
        [field]: secret,
      },
      params: {
        [field]: secret,
      },
    },
    statusCode: 400,
    requestId: 'redaction-check-001',
  });

  expect(log).toMatchObject({
    [field]: '[REDACTED]',
    payload: {
      [field]: '[REDACTED]',
    },
    req: {
      body: {
        [field]: '[REDACTED]',
        credentials: {
          [field]: '[REDACTED]',
        },
      },
      query: {
        [field]: '[REDACTED]',
      },
      params: {
        [field]: '[REDACTED]',
      },
    },
    statusCode: 400,
    requestId: 'redaction-check-001',
  });

  expect(JSON.stringify(log)).not.toContain(secret);
});

it('removes query tokens from logged URLs without modifying input', () => {
  const input = {
    req: {
      url: '/reset?token=fake-url-secret&page=2',
      originalUrl: '/reset?resetToken=fake-original-secret',
      headers: {
        referer: 'https://web.example.test/reset?token=fake-referer-secret',
      },
    },
  };

  const before = JSON.stringify(input);
  const log = captureLog(input);

  expect(log).toMatchObject({
    req: {
      url: '/reset',
      originalUrl: '/reset',
      headers: {
        referer: 'https://web.example.test/reset',
      },
    },
  });

  expect(JSON.stringify(log)).not.toContain('fake-url-secret');
  expect(JSON.stringify(log)).not.toContain('fake-original-secret');
  expect(JSON.stringify(log)).not.toContain('fake-referer-secret');
  expect(JSON.stringify(input)).toBe(before);
});
