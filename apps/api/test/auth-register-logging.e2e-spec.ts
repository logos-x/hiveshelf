import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { type Params, PARAMS_PROVIDER_TOKEN } from 'nestjs-pino';
import request from 'supertest';
import { expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module.ts';
import { configureHttpSecurity } from '../src/common/configure-http-security.ts';
import { buildLoggerParams } from '../src/logging/logger.config.ts';
import { PrismaService } from '../src/prisma/prisma.service.ts';

it('keeps registration passwords out of success and error logs', async () => {
  const origin = 'http://localhost:3000';
  const chunks: string[] = [];
  const params = buildLoggerParams({ isProd: true, level: 'info' });
  const options = params.pinoHttp;

  if (!options || Array.isArray(options) || 'write' in options) {
    throw new Error('Expected pinoHttp options object');
  }

  const capturedParams: Params = {
    ...params,
    pinoHttp: [
      options,
      {
        write(chunk: string) {
          chunks.push(chunk);
        },
      },
    ],
  };

  const fixture = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PARAMS_PROVIDER_TOKEN)
    .useValue(capturedParams)
    .compile();

  const app = fixture.createNestApplication<NestExpressApplication>({
    bodyParser: false,
  });

  function validInput(password: string) {
    return {
      email: `${randomUUID()}@example.com`,
      displayName: 'Reader',
      password,
      confirmPassword: password,
      acceptTerms: true,
    };
  }

  function post(body: object, requestId: string) {
    return request(app.getHttpServer())
      .post('/auth/register')
      .set('Origin', origin)
      .set('X-Request-Id', requestId)
      .send(body);
  }

  const successPassword = 'fixture-success-password-123!';
  const invalidPassword = 'fixture-validation-password-123!';
  const invalidConfirmation = 'fixture-validation-confirm-456!';
  const dbFailurePassword = 'fixture-db-failure-password-789!';

  try {
    configureHttpSecurity(app, [origin]);
    await app.init();

    await post(validInput(successPassword), 'register-log-success').expect(202);

    await post(
      {
        ...validInput(invalidPassword),
        confirmPassword: invalidConfirmation,
      },
      'register-log-validation',
    ).expect(400);

    // Driver error simulation contains sensitive value to test
    // service does not pass the original exception to the logger.
    vi.spyOn(app.get(PrismaService), '$transaction').mockRejectedValueOnce(
      new Error(`Driver error with test marker ${dbFailurePassword}`),
    );

    await post(validInput(dbFailurePassword), 'register-log-db-error').expect(
      503,
    );

    const output = chunks.join('');
    const entries: unknown[] = output
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as unknown);

    for (const [id, statusCode] of [
      ['register-log-success', 202],
      ['register-log-validation', 400],
      ['register-log-db-error', 503],
    ] as const) {
      expect(entries).toContainEqual(
        expect.objectContaining({
          req: expect.objectContaining({ id, url: '/auth/register' }),
          res: expect.objectContaining({ statusCode }),
        }),
      );
    }

    expect(entries).toContainEqual(
      expect.objectContaining({ code: 'REGISTRATION_PERSISTENCE_FAILED' }),
    );

    for (const secret of [
      successPassword,
      invalidPassword,
      invalidConfirmation,
      dbFailurePassword,
    ]) {
      expect(output).not.toContain(secret);
    }
  } finally {
    vi.restoreAllMocks();
    await app.close();
  }
});
