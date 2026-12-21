import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { apiErrorSchema, RegisterResponseSchema } from '@hiveshelf/shared';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.ts';
import { configureHttpSecurity } from '../src/common/configure-http-security.ts';
import { PrismaService } from '../src/prisma/prisma.service.ts';

const origin = 'http://localhost:3000';

describe('POST /auth/register', () => {
  let app: INestApplication<App> | undefined;

  beforeEach(async () => {
    const fixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    const testApp = fixture.createNestApplication<NestExpressApplication>({
      bodyParser: false,
    });

    app = testApp;
    configureHttpSecurity(testApp, [origin]);
    await testApp.init();
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  function validInput() {
    return {
      email: `${randomUUID()}@example.com`,
      displayName: 'Độc giả',
      password: 'Reading123!',
      confirmPassword: 'Reading123!',
      acceptTerms: true,
    };
  }

  function postRegister(body: object) {
    return request(app!.getHttpServer())
      .post('/auth/register')
      .set('Origin', origin)
      .send(body);
  }

  it('returns the same 202 body for a new and an existing email', async () => {
    const input = validInput();

    const first = await postRegister(input).expect(202);
    const duplicate = await postRegister({
      ...input,
      email: ` ${input.email.toUpperCase()} `,
    }).expect(202);

    expect(RegisterResponseSchema.parse(first.body)).toEqual({
      code: 'REGISTRATION_RECEIVED',
    });
    expect(duplicate.body).toEqual(first.body);
  });

  it.each([
    {
      name: 'short and mismatched password',
      patch: { password: 'short' },
      details: [
        { field: 'password', code: 'PASSWORD_TOO_SHORT' },
        {
          field: 'confirmPassword',
          code: 'PASSWORD_CONFIRMATION_MISMATCH',
        },
      ],
    },
    {
      name: 'password matches normalized email',
      patch: {
        email: ' Reader@Example.COM ',
        password: 'reader@example.com',
        confirmPassword: 'reader@example.com',
      },
      details: [{ field: 'password', code: 'PASSWORD_MATCHES_EMAIL' }],
    },
    {
      name: 'missing consent',
      patch: { acceptTerms: undefined },
      details: [{ field: 'acceptTerms', code: 'TERMS_REQUIRED' }],
    },
    {
      name: 'invalid locale',
      patch: { uiLocale: 'fr' },
      details: [{ field: 'uiLocale', code: 'INVALID_LOCALE' }],
    },
    {
      name: 'extra field',
      patch: { role: 'ADMIN' },
      details: [{ field: '', code: 'UNKNOWN_FIELD' }],
    },
  ])('returns validation details for $name', async ({ patch, details }) => {
    const input = { ...validInput(), ...patch };
    const response = await postRegister(input).expect(400);
    const error = apiErrorSchema.parse(response.body);

    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.details).toEqual(
      expect.arrayContaining(
        details.map((detail) => expect.objectContaining(detail)),
      ),
    );
    expect(response.text).not.toContain(input.password);

    const prisma = app!.get(PrismaService);
    expect(
      await prisma.user.count({
        where: { email: input.email.trim().toLowerCase() },
      }),
    ).toBe(0);
  });

  it('rejects a request without Origin', async () => {
    const response = await request(app!.getHttpServer())
      .post('/auth/register')
      .send(validInput())
      .expect(403);

    expect(apiErrorSchema.parse(response.body).code).toBe('FORBIDDEN');
  });

  it('returns 429 and Retry-After after three attempts', async () => {
    const input = { ...validInput(), acceptTerms: false };

    for (let attempt = 0; attempt < 3; attempt += 1) {
      await postRegister(input).expect(400);
    }

    const response = await postRegister(input).expect(429);

    expect(apiErrorSchema.parse(response.body).code).toBe('TOO_MANY_REQUESTS');
    expect(Number(response.headers['retry-after'])).toBeGreaterThan(0);
  });
});
