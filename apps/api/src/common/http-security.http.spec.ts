import 'reflect-metadata';
import {
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { PinoLogger } from 'nestjs-pino';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { apiErrorSchema } from '@hiveshelf/shared';
import { AllExceptionsFilter } from './all-exceptions.filter.js';
import { configureHttpSecurity } from './configure-http-security.js';
import { z } from 'zod';
import { ZodValidationPipe } from './zod-validation.pipe.ts';
import { ConfigService } from '@nestjs/config';
import { Env } from '../config/env.schema.ts';
import { AuthOriginGuard } from './auth-origin.guard.ts';

const WEB_ORIGIN = 'https://web.example.test';

const validationSchema = z
  .object({
    email: z.email(),
    password: z.string().min(12),
  })
  .strict();

type ValidationInput = z.infer<typeof validationSchema>;

@Controller('security-test')
class SecurityTestController {
  @Get()
  read() {
    return { ok: true };
  }

  @Post()
  write() {
    return { ok: true };
  }

  @Post('validate')
  validate(
    @Body(new ZodValidationPipe(validationSchema))
    body: ValidationInput,
  ) {
    return { email: body.email };
  }
}

@Controller('auth-origin-test')
@UseGuards(
  new AuthOriginGuard(
    new ConfigService<Env, true>({
      WEB_ORIGIN,
    }),
  ),
)
class AuthOriginTestController {
  @Get()
  read() {
    return { ok: true };
  }

  @Post()
  create() {
    return { ok: true };
  }

  @Put()
  replace() {
    return { ok: true };
  }

  @Patch()
  update() {
    return { ok: true };
  }

  @Delete()
  remove() {
    return { ok: true };
  }
}

function expectSecurityHeaders(headers: Record<string, unknown>) {
  expect(headers['x-powered-by']).toBeUndefined();
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['x-frame-options']).toBe('SAMEORIGIN');
  expect(headers['referrer-policy']).toBe('no-referrer');
  expect(headers['content-security-policy']).toEqual(expect.any(String));
}

describe('HTTP security foundation', () => {
  let app: NestExpressApplication;
  let server: App;

  beforeAll(async () => {
    const fixture = await Test.createTestingModule({
      controllers: [SecurityTestController, AuthOriginTestController],
    }).compile();

    app = fixture.createNestApplication<NestExpressApplication>({
      bodyParser: false,
      logger: false,
    });

    configureHttpSecurity(app, [WEB_ORIGIN]);

    const logger = {
      error: vi.fn(),
      warn: vi.fn(),
    } as unknown as PinoLogger;

    app.useGlobalFilters(new AllExceptionsFilter(logger));

    await app.init();
    server = app.getHttpServer() as App;
  });

  afterAll(async () => {
    await app?.close();
  });

  it.each([
    ['/security-test', 200],
    ['/missing-route', 404],
  ])('sets security headers on %s', async (path, status) => {
    const response = await request(server).get(path).expect(status);
    expectSecurityHeaders(response.headers);
  });

  it('allows the configured origin with credentials', async () => {
    const response = await request(server)
      .get('/security-test')
      .set('Origin', WEB_ORIGIN)
      .expect(200);

    expect(response.headers['access-control-allow-origin']).toBe(WEB_ORIGIN);
    expect(response.headers['access-control-allow-credentials']).toBe('true');
    expect(response.headers.vary).toContain('Origin');
  });

  it('allows preflight from the configured origin', async () => {
    const response = await request(server)
      .options('/security-test')
      .set('Origin', WEB_ORIGIN)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type')
      .expect(204);

    expect(response.headers['access-control-allow-origin']).toBe(WEB_ORIGIN);
    expect(response.headers['access-control-allow-credentials']).toBe('true');
    expect(response.headers['access-control-allow-methods']).toContain('POST');
    expect(response.headers['access-control-allow-headers']).toContain(
      'content-type',
    );
  });

  it.each([
    'https://attacker.example',
    'https://web.example.test.attacker.example',
    'null',
  ])('does not authorize CORS for %s', async (origin) => {
    const response = await request(server)
      .options('/security-test')
      .set('Origin', origin)
      .set('Access-Control-Request-Method', 'POST')
      .expect(204);

    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('keeps public GET accessible without Origin', async () => {
    await request(server).get('/security-test').expect(200);
  });

  it('returns safe VALIDATION_ERROR for malformed JSON', async () => {
    const response = await request(server)
      .post('/security-test')
      .set('Content-Type', 'application/json')
      .set('X-Request-Id', 'security-test-001')
      .send('{"password":"fake-secret",')
      .expect(400);

    const body = apiErrorSchema.parse(response.body);

    expect(body).toEqual({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Invalid JSON body',
      requestId: 'security-test-001',
    });

    expect(response.headers['x-request-id']).toBe(body.requestId);
    expect(response.text).not.toContain('fake-secret');
    expect(body).not.toHaveProperty('stack');
    expectSecurityHeaders(response.headers);
  });

  it('returns 413 with a generated request ID for oversized JSON', async () => {
    const response = await request(server)
      .post('/security-test')
      .send({ password: 'x'.repeat(110 * 1024) })
      .expect(413);

    const body = apiErrorSchema.parse(response.body);

    expect(body).toMatchObject({
      statusCode: 413,
      code: 'PAYLOAD_TOO_LARGE',
      message: 'Request body is too large',
    });

    expect(body.requestId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(response.headers['x-request-id']).toBe(body.requestId);
    expect(body).not.toHaveProperty('stack');
    expectSecurityHeaders(response.headers);
  });

  it('accepts a valid JSON body within the limit', async () => {
    await request(server)
      .post('/security-test')
      .send({ value: 'valid' })
      .expect(201, { ok: true });
  });

  it('returns 413 for too many form parameters', async () => {
    const response = await request(server)
      .post('/security-test')
      .set('Content-Type', 'application/x-www-form-urlencoded')
      .send(
        Array.from({ length: 101 }, (_, index) => `field${index}=fake`).join(
          '&',
        ),
      )
      .expect(413);

    expect(apiErrorSchema.parse(response.body)).toMatchObject({
      statusCode: 413,
      code: 'PAYLOAD_TOO_LARGE',
      message: 'Request body is too large',
    });
    expectSecurityHeaders(response.headers);
  });

  it('returns 415 for an unsupported JSON charset without exposing parser details', async () => {
    const response = await request(server)
      .post('/security-test')
      .set('Content-Type', 'application/json; charset=iso-8859-1')
      .send('{"password":"fake-charset-secret"}')
      .expect(415);

    expect(apiErrorSchema.parse(response.body)).toMatchObject({
      statusCode: 415,
      code: 'HTTP_ERROR',
      message: 'Unsupported request body encoding',
    });
    expect(response.text).not.toContain('fake-charset-secret');
    expect(response.body).not.toHaveProperty('stack');
  });

  it('returns 400 for malformed compressed input without exposing parser details', async () => {
    const response = await request(server)
      .post('/security-test')
      .set('Content-Type', 'application/json')
      .set('Content-Encoding', 'gzip')
      .send(Buffer.from('fake-invalid-compressed-secret'))
      .expect(400);

    expect(apiErrorSchema.parse(response.body)).toMatchObject({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Invalid request body',
    });
    expect(response.text).not.toContain('fake-invalid-compressed-secret');
    expect(response.body).not.toHaveProperty('stack');
  });

  it('accepts valid input through the route validation pipe', async () => {
    await request(server)
      .post('/security-test/validate')
      .send({
        email: 'developer@example.test',
        password: 'fake-password-123',
      })
      .expect(201, {
        email: 'developer@example.test',
      });
  });

  it('returns the standard validation error without exposing input', async () => {
    const response = await request(server)
      .post('/security-test/validate')
      .set('X-Request-Id', 'validation-test-001')
      .send({
        email: 'invalid-email',
        password: 'fake',
      })
      .expect(400);

    const body = apiErrorSchema.parse(response.body);

    expect(body).toMatchObject({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Validation failed',
      requestId: 'validation-test-001',
    });

    expect(body.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'email' }),
        expect.objectContaining({ field: 'password' }),
      ]),
    );

    expect(response.headers['x-request-id']).toBe(body.requestId);
    expect(response.text).not.toContain('invalid-email');
    expect(response.text).not.toContain('fake');
    expect(body).not.toHaveProperty('stack');
    expectSecurityHeaders(response.headers);
  });

  describe('AuthOriginGuard over HTTP', () => {
    it('allows a read-only GET without Origin', async () => {
      await request(server).get('/auth-origin-test').expect(200, { ok: true });
    });

    it('keeps an unguarded public route accessible', async () => {
      await request(server).get('/security-test').expect(200, { ok: true });
    });

    describe.each(['post', 'put', 'patch', 'delete'] as const)(
      '%s requests',
      (method) => {
        it('allows the exact configured Origin', async () => {
          const response = await request(server)
            [method]('/auth-origin-test')
            .set('Origin', WEB_ORIGIN)
            .send({})
            .expect(method === 'post' ? 201 : 200);

          expect(response.body).toEqual({ ok: true });
          expectSecurityHeaders(response.headers);
        });

        it.each([
          undefined,
          'null',
          'https://attacker.example',
          'https://web.example.test.attacker.example',
          'http://web.example.test',
          'https://web.example.test:8443',
        ])('rejects Origin %s with standard 403', async (origin) => {
          const pending = request(server)
            [method]('/auth-origin-test')
            .set('X-Request-Id', 'origin-check-001');

          if (origin !== undefined) {
            pending.set('Origin', origin);
          }

          const response = await pending.send({}).expect(403);
          const body = apiErrorSchema.parse(response.body);

          expect(body).toEqual({
            statusCode: 403,
            code: 'FORBIDDEN',
            message: 'Origin is not allowed',
            requestId: 'origin-check-001',
          });

          expect(response.headers['x-request-id']).toBe(body.requestId);
          expect(body).not.toHaveProperty('stack');
          expectSecurityHeaders(response.headers);
        });

        it.each([undefined, 'https://attacker.example'])(
          'ignores forwarded Origin when Origin is %s',
          async (origin) => {
            const pending = request(server)
              [method]('/auth-origin-test')
              .set('X-Forwarded-Origin', WEB_ORIGIN)
              .set('Referer', `${WEB_ORIGIN}/login`);

            if (origin !== undefined) {
              pending.set('Origin', origin);
            }

            const response = await pending.send({}).expect(403);

            expect(apiErrorSchema.parse(response.body).code).toBe('FORBIDDEN');
          },
        );
      },
    );
  });
});
