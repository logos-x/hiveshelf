import 'reflect-metadata';
import { Controller, Get, Req } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { getOptionsToken } from '@nestjs/throttler';
import type { Request } from 'express';
import type { PinoLogger } from 'nestjs-pino';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiErrorSchema } from '@hiveshelf/shared';
import { ApiRateLimitModule } from './api-rate-limit.module.js';
import { AllExceptionsFilter } from './all-exceptions.filter.js';
import { configureHttpSecurity } from './configure-http-security.js';

@Controller('rate-limit-test')
class RateLimitTestController {
  @Get()
  read(@Req() req: Request) {
    return {
      ip: req.ip,
      ips: req.ips,
    };
  }
}

describe('Rate limiting over HTTP', () => {
  let app: NestExpressApplication;
  let server: App;

  beforeEach(async () => {
    const fixture = await Test.createTestingModule({
      imports: [ApiRateLimitModule],
      controllers: [RateLimitTestController],
    })
      .overrideProvider(getOptionsToken())
      .useValue([
        {
          name: 'default',
          ttl: 60_000,
          limit: 2,
        },
      ])
      .compile();

    app = fixture.createNestApplication<NestExpressApplication>({
      bodyParser: false,
      logger: false,
    });

    configureHttpSecurity(app, ['https://web.example.test']);

    const logger = {
      error: vi.fn(),
      warn: vi.fn(),
    } as unknown as PinoLogger;

    app.useGlobalFilters(new AllExceptionsFilter(logger));

    await app.init();
    server = app.getHttpServer() as App;
  });

  afterEach(async () => {
    await app?.close();
  });

  it('allows requests within the limit', async () => {
    const first = await request(server).get('/rate-limit-test').expect(200);

    const second = await request(server).get('/rate-limit-test').expect(200);

    expect(first.headers['x-ratelimit-limit']).toBe('2');
    expect(first.headers['x-ratelimit-remaining']).toBe('1');
    expect(second.headers['x-ratelimit-remaining']).toBe('0');
  });

  it('returns the standard 429 error after exceeding the limit', async () => {
    await request(server).get('/rate-limit-test').expect(200);
    await request(server).get('/rate-limit-test').expect(200);

    const response = await request(server)
      .get('/rate-limit-test')
      .set('X-Request-Id', 'rate-limit-check-001')
      .expect(429);

    const body = apiErrorSchema.parse(response.body);

    expect(body).toMatchObject({
      statusCode: 429,
      code: 'TOO_MANY_REQUESTS',
      requestId: 'rate-limit-check-001',
    });

    expect(body.message).toEqual(expect.any(String));
    expect(body).not.toHaveProperty('stack');
    expect(response.headers['x-request-id']).toBe(body.requestId);

    const retryAfter = Number(response.headers['retry-after']);
    expect(Number.isFinite(retryAfter)).toBe(true);
    expect(retryAfter).toBeGreaterThan(0);

    expect(response.headers['x-powered-by']).toBeUndefined();
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['content-security-policy']).toEqual(
      expect.any(String),
    );
  });

  it('cannot bypass the limit by changing forwarded IP headers', async () => {
    const first = await request(server).get('/rate-limit-test').expect(200);

    const second = await request(server)
      .get('/rate-limit-test')
      .set('X-Forwarded-For', '198.51.100.10')
      .set('X-Real-IP', '198.51.100.10')
      .expect(200);

    // IP vẫn lấy từ kết nối trực tiếp, không từ header giả.
    expect(first.body.ip).toEqual(expect.any(String));
    expect(second.body.ip).toBe(first.body.ip);
    expect(first.body.ips).toEqual([]);
    expect(second.body.ips).toEqual([]);

    const blocked = await request(server)
      .get('/rate-limit-test')
      .set('X-Forwarded-For', '203.0.113.20, 198.51.100.30')
      .set('X-Real-IP', '203.0.113.20')
      .expect(429);

    expect(apiErrorSchema.parse(blocked.body).code).toBe('TOO_MANY_REQUESTS');

    // Đổi sang IP giả khác vẫn không tạo được bộ đếm mới.
    await request(server)
      .get('/rate-limit-test')
      .set('X-Forwarded-For', '192.0.2.40')
      .expect(429);
  });
});
