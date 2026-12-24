import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { getLoggerToken } from 'nestjs-pino';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module.ts';
import { EmailVerificationService } from '../src/auth/email-verification.service.ts';
import { EmailVerificationTokenService } from '../src/auth/email-verification-token.service.ts';
import { ResendVerificationService } from '../src/auth/resend-verification.service.ts';
import { configureHttpSecurity } from '../src/common/configure-http-security.ts';
import { EMAIL_SERVICE } from '../src/email/email.service.ts';
import { InMemoryEmailService } from '../src/email/in-memory-email.service.ts';
import { TemplateRenderer } from '../src/email/template-renderer.ts';
import { PrismaService } from '../src/prisma/prisma.service.ts';

const origin = 'http://localhost:3000';
const neutral = { code: 'VERIFICATION_EMAIL_REQUEST_RECEIVED' };
const tokens = new EmailVerificationTokenService();

async function createHarness() {
  const email = new InMemoryEmailService(new TemplateRenderer());
  const logger = { error: vi.fn() };
  const fixture = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(EMAIL_SERVICE)
    .useValue(email)
    .overrideProvider(getLoggerToken(ResendVerificationService.name))
    .useValue(logger)
    .compile();
  const app = fixture.createNestApplication<NestExpressApplication>({
    bodyParser: false,
    logger: false,
  });
  configureHttpSecurity(app, [origin]);
  await app.init();

  // Observe job completion only to prevent teardown with in-flight background work.
  // HTTP requests still use the real controller, service, database and adapter.
  const worker = app.get(ResendVerificationService) as unknown as {
    deliver(email: string): Promise<void>;
  };
  const deliver = worker.deliver.bind(worker);
  const jobs: Promise<void>[] = [];
  vi.spyOn(worker, 'deliver').mockImplementation((email) => {
    const result = deliver(email);
    jobs.push(result);
    return result;
  });

  return {
    app,
    email,
    logger,
    jobs,
    server: app.getHttpServer() as App,
    prisma: app.get(PrismaService),
    verification: app.get(EmailVerificationService),
  };
}

type Harness = Awaited<ReturnType<typeof createHarness>>;
let h: Harness;
let instances: Harness[];

beforeEach(async () => {
  instances = [];
  h = await createHarness();
  instances.push(h);
});

afterEach(async () => {
  try {
    for (const instance of instances) {
      await Promise.allSettled(instance.jobs);
      await instance.app.close();
    }
  } finally {
    vi.restoreAllMocks();
  }
});

function post(path: string, body: object, instance = h) {
  return request(instance.server)
    .post(`/auth/${path}`)
    .set('Origin', origin)
    .send(body);
}

async function jobsDone(instance = h, count = 1) {
  await vi.waitFor(() => expect(instance.jobs).toHaveLength(count));
  await Promise.allSettled(instance.jobs);
  // Let the outer request().catch(...) log rejected jobs.
  await new Promise<void>((resolve) => setImmediate(resolve));
}

async function user(
  status:
    'UNVERIFIED' | 'ACTIVE' | 'LOCKED' | 'BANNED' | 'DELETED' = 'UNVERIFIED',
) {
  return h.prisma.user.create({
    data: {
      email: `${randomUUID()}@example.com`,
      displayName: 'Reader',
      passwordHash: 'not-used-in-api-tests',
      uiLocale: 'en',
      status,
    },
  });
}

describe('Email verification HTTP API', () => {
  it.each([
    { state: 'valid', code: 'EMAIL_VERIFIED' },
    { state: 'expired', code: 'VERIFICATION_TOKEN_EXPIRED' },
    { state: 'used', code: 'VERIFICATION_TOKEN_USED' },
    { state: 'revoked', code: 'VERIFICATION_TOKEN_REVOKED' },
  ])('returns the result for a $state token', async ({ state, code }) => {
    const account = await user();
    const issued = await h.verification.issueForUser(
      account.id,
      'registration',
    );
    if (!issued) throw new Error('Expected token issuance');
    const where = { tokenHash: tokens.hash(issued.token) };
    if (state === 'expired')
      await h.prisma.emailVerificationToken.update({
        where,
        data: { expiresAt: new Date('2000-01-01') },
      });
    if (state === 'used') await h.verification.verify(issued.token);
    if (state === 'revoked')
      await h.prisma.emailVerificationToken.update({
        where,
        data: { revokedAt: new Date() },
      });
    const before = await h.prisma.emailVerificationToken.findUniqueOrThrow({
      where,
    });

    const response = await post('verify-email', { token: issued.token }).expect(
      200,
    );
    expect(response.body).toEqual({ code });
    expect(response.text).not.toContain(issued.token);
    const stored = await h.prisma.emailVerificationToken.findUniqueOrThrow({
      where,
    });
    const updated = await h.prisma.user.findUniqueOrThrow({
      where: { id: account.id },
    });
    if (state === 'valid') {
      expect(updated.status).toBe('ACTIVE');
      expect(stored.usedAt).toBeInstanceOf(Date);
      expect(updated.emailVerifiedAt).toEqual(stored.usedAt);
    } else {
      expect(stored).toEqual(before);
      expect(updated.status).toBe(state === 'used' ? 'ACTIVE' : 'UNVERIFIED');
    }
  });

  it('returns INVALID for a well-formed unknown token', async () => {
    expect(
      (await post('verify-email', { token: tokens.issue().token }).expect(200))
        .body,
    ).toEqual({ code: 'VERIFICATION_TOKEN_INVALID' });
  });

  it('allows exactly one concurrent HTTP verification to succeed', async () => {
    const account = await user();
    const issued = await h.verification.issueForUser(
      account.id,
      'registration',
    );
    if (!issued) throw new Error('Expected token issuance');
    const responses = await Promise.all([
      post('verify-email', { token: issued.token }).expect(200),
      post('verify-email', { token: issued.token }).expect(200),
    ]);
    expect(responses.map((response) => response.body.code).sort()).toEqual([
      'EMAIL_VERIFIED',
      'VERIFICATION_TOKEN_USED',
    ]);
  });

  it.each(['verify-email', 'resend-verification'])(
    'rejects GET /auth/%s without mutation',
    async (path) => {
      const account = await user();
      const issued = await h.verification.issueForUser(
        account.id,
        'registration',
      );
      if (!issued) throw new Error('Expected token issuance');
      const before = await h.prisma.emailVerificationToken.findMany({
        where: { userId: account.id },
      });
      await request(h.server).get(`/auth/${path}`).expect(404);
      expect(
        await h.prisma.emailVerificationToken.findMany({
          where: { userId: account.id },
        }),
      ).toEqual(before);
    },
  );

  it.each(['verify-email', 'resend-verification'])(
    'rejects malformed body for %s without echoing sensitive input',
    async (path) => {
      const secret = 'private-invalid-input';
      const body =
        path === 'verify-email' ? { token: secret } : { email: secret };
      const response = await post(path, body).expect(400);
      expect(response.body.code).toBe('VALIDATION_ERROR');
      expect(response.text).not.toContain(secret);
      expect(h.jobs).toHaveLength(0);
    },
  );

  it.each(['verify-email', 'resend-verification'])(
    'rejects extra fields for %s',
    async (path) => {
      const body =
        path === 'verify-email'
          ? { token: tokens.issue().token, userId: 'extra' }
          : { email: 'reader@example.com', userId: 'extra' };
      expect((await post(path, body).expect(400)).body.code).toBe(
        'VALIDATION_ERROR',
      );
    },
  );

  for (const path of ['verify-email', 'resend-verification']) {
    it.each([
      undefined,
      'null',
      'https://attacker.example',
      `${origin}.attacker.example`,
    ])(`rejects Origin %s on ${path}`, async (requestOrigin) => {
      const req = request(h.server).post(`/auth/${path}`);
      if (requestOrigin !== undefined) req.set('Origin', requestOrigin);
      const body =
        path === 'verify-email'
          ? { token: tokens.issue().token }
          : { email: 'reader@example.com' };
      const response = await req.send(body).expect(403);
      expect(response.body.code).toBe('FORBIDDEN');
      expect(h.jobs).toHaveLength(0);
    });
  }

  it.each([
    { path: 'verify-email', limit: 10 },
    { path: 'resend-verification', limit: 3 },
  ])(
    'enforces the actual $path IP limit despite spoofed forwarded headers',
    async ({ path, limit }) => {
      const body =
        path === 'verify-email'
          ? { token: tokens.issue().token }
          : { email: 'unknown@example.com' };
      for (let index = 0; index < limit; index += 1) {
        await post(path, body)
          .set('X-Forwarded-For', `203.0.113.${index + 1}`)
          .expect(path === 'verify-email' ? 200 : 202);
      }
      const response = await post(path, body)
        .set('X-Forwarded-For', '198.51.100.10')
        .expect(429);
      expect(response.body.code).toBe('TOO_MANY_REQUESTS');
      expect(Number(response.headers['retry-after'])).toBeGreaterThan(0);
      if (path === 'resend-verification') await jobsDone(h, limit);
    },
  );

  it('normalizes email, sends the replacement and revokes the previous token', async () => {
    const account = await user();
    const initial = await h.verification.issueForUser(
      account.id,
      'registration',
    );
    if (!initial) throw new Error('Expected initial token');
    expect(
      (
        await post('resend-verification', {
          email: ` ${account.email.toUpperCase()} `,
        }).expect(202)
      ).body,
    ).toEqual(neutral);
    await jobsDone();
    expect(h.email.outbox).toHaveLength(1);
    expect(h.email.outbox[0]).toMatchObject({
      to: account.email,
      subject: 'Verify your email address for HiveShelf',
    });
    expect(
      (
        await h.prisma.emailVerificationToken.findUniqueOrThrow({
          where: { tokenHash: tokens.hash(initial.token) },
        })
      ).revokedAt,
    ).toBeInstanceOf(Date);
    expect(
      await h.prisma.emailVerificationToken.count({
        where: { userId: account.id, revokedAt: null, usedAt: null },
      }),
    ).toBe(1);
    expect(h.logger.error).not.toHaveBeenCalled();
  });

  it.each(['ACTIVE', 'LOCKED', 'BANNED', 'DELETED'] as const)(
    'returns the same response for %s and unknown accounts without sending mail',
    async (status) => {
      const account = await user(status);
      const existing = await post('resend-verification', {
        email: account.email,
      }).expect(202);
      const unknown = await post('resend-verification', {
        email: `${randomUUID()}@example.com`,
      }).expect(202);
      await jobsDone(h, 2);
      expect(existing.body).toEqual(neutral);
      expect(unknown.body).toEqual(existing.body);
      expect(h.email.outbox).toHaveLength(0);
      expect(
        await h.prisma.emailVerificationToken.count({
          where: { userId: account.id },
        }),
      ).toBe(0);
      expect(
        await h.prisma.user.findUniqueOrThrow({ where: { id: account.id } }),
      ).toEqual(account);
    },
  );

  it('keeps account quota in the database when a fresh app has a fresh IP limiter', async () => {
    const account = await user();
    for (let index = 0; index < 3; index += 1)
      await post('resend-verification', { email: account.email }).expect(202);
    await jobsDone(h, 3);
    expect(h.email.outbox).toHaveLength(3);
    const before = await h.prisma.emailVerificationToken.findMany({
      where: { userId: account.id },
      orderBy: { id: 'asc' },
    });
    expect(before).toHaveLength(3);

    const fresh = await createHarness();
    instances.push(fresh);
    for (let index = 0; index < 3; index += 1) {
      expect(
        (
          await post(
            'resend-verification',
            { email: account.email },
            fresh,
          ).expect(202)
        ).body,
      ).toEqual(neutral);
    }
    await jobsDone(fresh, 3);
    expect(fresh.email.outbox).toHaveLength(0);
    expect(
      await fresh.prisma.emailVerificationToken.findMany({
        where: { userId: account.id },
        orderBy: { id: 'asc' },
      }),
    ).toEqual(before);
  });

  it('returns 202 and preserves committed tokens on adapter failure while logging safe fields', async () => {
    const account = await user();
    vi.spyOn(h.email, 'send').mockRejectedValue(
      new Error(`provider-private ${account.email}`),
    );
    expect(
      (await post('resend-verification', { email: account.email }).expect(202))
        .body,
    ).toEqual(neutral);
    await jobsDone();
    const stored = await h.prisma.emailVerificationToken.findMany({
      where: { userId: account.id },
    });
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ revokedAt: null, usedAt: null });
    expect(
      await h.prisma.user.findUniqueOrThrow({ where: { id: account.id } }),
    ).toEqual(account);
    expect(h.logger.error).toHaveBeenCalledExactlyOnceWith(
      { code: 'EMAIL_VERIFICATION_RESEND_FAILED' },
      'Verification email resend failed',
    );
    expect(JSON.stringify(h.logger.error.mock.calls)).not.toContain(
      account.email,
    );
    expect(JSON.stringify(h.logger.error.mock.calls)).not.toContain(
      'provider-private',
    );
  });

  it('returns HTTP 202 before a pending email delivery finishes', async () => {
    const account = await user();
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    const send = vi.spyOn(h.email, 'send').mockReturnValue(pending);
    let status: number | undefined;
    const response = post('resend-verification', { email: account.email }).then(
      (result) => {
        status = result.status;
        return result;
      },
    );
    try {
      await vi.waitFor(() => {
        expect(send).toHaveBeenCalledTimes(1);
        expect(status).toBe(202);
      });
    } finally {
      release();
      await response;
      await jobsDone();
    }
  });
});
