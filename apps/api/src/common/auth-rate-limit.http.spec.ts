import 'reflect-metadata';
import { Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { PinoLogger } from 'nestjs-pino';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiErrorSchema } from '@hiveshelf/shared';
import type { Env } from '../config/env.schema.js';
import { AllExceptionsFilter } from './all-exceptions.filter.js';
import { ApiRateLimitModule } from './api-rate-limit.module.js';
import { AuthOriginGuard } from './auth-origin.guard.js';
import { AuthRateLimit } from './auth-rate-limit.decorator.js';
import { configureHttpSecurity } from './configure-http-security.js';

const WEB_ORIGIN = 'https://web.example.test';

@Controller('auth-rate-test')
@UseGuards(new AuthOriginGuard(new ConfigService<Env, true>({ WEB_ORIGIN })))
class AuthRateTestController {
  @Post('register')
  @AuthRateLimit('register')
  register() {
    return { ok: true };
  }

  @Post('login')
  @AuthRateLimit('login')
  login() {
    return { ok: true };
  }

  @Post('refresh')
  @AuthRateLimit('refresh')
  refresh() {
    return { ok: true };
  }

  @Post('resend')
  @AuthRateLimit('resend')
  resend() {
    return { ok: true };
  }

  @Post('verify')
  @AuthRateLimit('verify')
  verify() {
    return { ok: true };
  }

  @Post('forgot')
  @AuthRateLimit('forgot')
  forgot() {
    return { ok: true };
  }

  @Post('reset')
  @AuthRateLimit('reset')
  reset() {
    return { ok: true };
  }
}

@Controller('public-rate-test')
class PublicRateTestController {
  @Get()
  read() {
    return { ok: true };
  }
}

describe('Auth rate-limit policies over HTTP', () => {
  let app: NestExpressApplication;
  let server: App;

  beforeEach(async () => {
    const fixture = await Test.createTestingModule({
      imports: [ApiRateLimitModule],
      controllers: [AuthRateTestController, PublicRateTestController],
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

  afterEach(async () => {
    try {
      await app?.close();
    } finally {
      vi.restoreAllMocks();
    }
  });

  function callAuth(action: string) {
    return request(server)
      .post(`/auth-rate-test/${action}`)
      .set('Origin', WEB_ORIGIN)
      .set('X-Request-Id', 'auth-rate-check-001')
      .send({});
  }

  it.each([
    { action: 'register', limit: 3, ttlMs: 900_000 },
    { action: 'login', limit: 5, ttlMs: 60_000 },
    { action: 'refresh', limit: 30, ttlMs: 60_000 },
    { action: 'resend', limit: 3, ttlMs: 900_000 },
    { action: 'verify', limit: 10, ttlMs: 900_000 },
    { action: 'forgot', limit: 3, ttlMs: 900_000 },
    { action: 'reset', limit: 5, ttlMs: 900_000 },
  ])(
    '$action enforces its limit and block duration',
    async ({ action, limit, ttlMs }) => {
      let now = Date.now();
      vi.spyOn(Date, 'now').mockImplementation(() => now);

      for (let index = 0; index < limit; index += 1) {
        const response = await callAuth(action).expect(201);

        expect(response.headers['x-ratelimit-limit']).toBe(String(limit));
        expect(response.headers['x-ratelimit-remaining']).toBe(
          String(limit - index - 1),
        );
        expect(response.headers['x-ratelimit-reset']).toBe(
          String(ttlMs / 1000),
        );
      }

      const blocked = await callAuth(action).expect(429);

      expect(apiErrorSchema.parse(blocked.body)).toMatchObject({
        statusCode: 429,
        code: 'TOO_MANY_REQUESTS',
        requestId: 'auth-rate-check-001',
      });
      expect(blocked.headers['x-request-id']).toBe('auth-rate-check-001');
      expect(blocked.headers['retry-after']).toBe(String(ttlMs / 1000));
      expect(blocked.body).not.toHaveProperty('stack');

      // Ngay trước khi hết thời gian chặn: vẫn bị từ chối.
      now += ttlMs - 1;
      await callAuth(action).expect(429);

      // Sau khi hết thời gian chặn: được phép trở lại.
      now += 2;
      const recovered = await callAuth(action).expect(201);

      expect(recovered.headers['x-ratelimit-remaining']).toBe(
        String(limit - 1),
      );
    },
  );

  it('keeps the default 120-request limit for public routes', async () => {
    const first = await request(server).get('/public-rate-test').expect(200);

    expect(first.headers['x-ratelimit-limit']).toBe('120');
    expect(first.headers['x-ratelimit-remaining']).toBe('119');

    for (let index = 1; index < 120; index += 1) {
      await request(server).get('/public-rate-test').expect(200);
    }

    const blocked = await request(server).get('/public-rate-test').expect(429);

    expect(apiErrorSchema.parse(blocked.body).code).toBe('TOO_MANY_REQUESTS');
  });

  it('keeps public and other auth routes accessible when login is blocked', async () => {
    for (let index = 0; index < 5; index += 1) {
      await callAuth('login').expect(201);
    }

    await callAuth('login').expect(429);

    const publicResponse = await request(server)
      .get('/public-rate-test')
      .expect(200);

    expect(publicResponse.headers['x-ratelimit-limit']).toBe('120');
    expect(publicResponse.headers['x-ratelimit-remaining']).toBe('119');

    const registerResponse = await callAuth('register').expect(201);

    expect(registerResponse.headers['x-ratelimit-limit']).toBe('3');
    expect(registerResponse.headers['x-ratelimit-remaining']).toBe('2');
  });
});
