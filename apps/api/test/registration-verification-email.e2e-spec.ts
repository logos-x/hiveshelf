import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';
import { getLoggerToken } from 'nestjs-pino';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  inject,
  it,
  vi,
} from 'vitest';
import { AppModule } from '../src/app.module.ts';
import { RegisterService } from '../src/auth/register.service.ts';
import { EmailVerificationTokenService } from '../src/auth/email-verification-token.service.ts';
import { SendVerificationEmailHandler } from '../src/auth/events/send-verification-email.handler.ts';
import {
  USER_REGISTERED_EVENT,
  USER_REGISTERED_PUBLISHER,
  type UserRegisteredPublisher,
} from '../src/auth/events/user-registered.event.ts';
import type { Env } from '../src/config/env.schema.ts';
import { EMAIL_SERVICE } from '../src/email/email.service.ts';
import { InMemoryEmailService } from '../src/email/in-memory-email.service.ts';
import { TemplateRenderer } from '../src/email/template-renderer.ts';
import { PrismaService } from '../src/prisma/prisma.service.ts';

let observer: PrismaService;
let fixture: TestingModule;
let email: InMemoryEmailService;
let pending: Promise<void>[];
let logger: { error: ReturnType<typeof vi.fn> };

beforeAll(async () => {
  // A separate connection must see committed rows before the adapter is invoked.
  observer = new PrismaService(
    new ConfigService<Env, true>({ DATABASE_URL: inject('testDatabaseUrl') }),
  );
  await observer.$connect();
});

afterAll(async () => {
  await observer?.$disconnect();
});

beforeEach(async () => {
  email = new InMemoryEmailService(new TemplateRenderer());
  logger = { error: vi.fn() };
  pending = [];
  fixture = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(EMAIL_SERVICE)
    .useValue(email)
    .overrideProvider(getLoggerToken(SendVerificationEmailHandler.name))
    .useValue(logger)
    .compile();
  await fixture.init();

  const handler = fixture.get(SendVerificationEmailHandler);
  const handle = handler.handle.bind(handler);
  vi.spyOn(handler, 'handle').mockImplementation((event) => {
    const result = handle(event);
    pending.push(result);
    return result;
  });
});

afterEach(async () => {
  try {
    await Promise.allSettled(pending);
  } finally {
    vi.restoreAllMocks();
    await fixture?.close();
  }
});

async function waitForHandlers(count: number) {
  await vi.waitFor(() => expect(pending).toHaveLength(count));
  await Promise.all(pending);
}

function input(locale: 'vi' | 'en' = 'vi') {
  return {
    email: `${randomUUID()}@example.com`,
    displayName: 'Reader',
    password: 'Reading123!',
    confirmPassword: 'Reading123!',
    acceptTerms: true,
    uiLocale: locale,
  };
}

describe('Registration verification email wiring', () => {
  it.each(['vi', 'en'] as const)(
    'delivers %s email only after user, role and token commit and ignores duplicate events',
    async (locale) => {
      const registration = input(locale);
      const originalSend = email.send.bind(email);
      const send = vi
        .spyOn(email, 'send')
        .mockImplementation(async (message) => {
          if (message.template !== 'verify-email')
            throw new Error('Expected verification email');
          const user = await observer.user.findUniqueOrThrow({
            where: { email: registration.email },
            include: { userRoles: { include: { role: true } } },
          });
          expect(user.status).toBe('UNVERIFIED');
          expect(user.emailVerifiedAt).toBeNull();
          expect(user.userRoles.map(({ role }) => role.code)).toEqual([
            'READER',
          ]);

          const url = new URL(message.data.verificationUrl);
          expect(url.origin).toBe('http://localhost:3000');
          expect(url.pathname).toBe(`/${locale}/verify-email`);
          expect(url.search).toBe('');
          const token = new URLSearchParams(url.hash.slice(1)).get('token');
          if (!token) throw new Error('Expected a token in the URL fragment');
          const stored =
            await observer.emailVerificationToken.findUniqueOrThrow({
              where: {
                tokenHash: new EmailVerificationTokenService().hash(token),
              },
            });
          expect(stored.userId).toBe(user.id);
          expect(stored.usedAt).toBeNull();
          expect(stored.revokedAt).toBeNull();
          expect(JSON.stringify(stored)).not.toContain(token);
          await originalSend(message);
        });

      const register = fixture.get(RegisterService);
      expect(await register.register(registration)).toEqual({
        code: 'REGISTRATION_RECEIVED',
      });
      await waitForHandlers(1);

      // Outbox proves the adapter assertions completed rather than being caught by the handler.
      expect(email.outbox).toHaveLength(1);
      expect(email.outbox[0]).toMatchObject({
        to: registration.email,
        subject:
          locale === 'vi'
            ? 'Xác thực email của bạn tại HiveShelf'
            : 'Verify your email address for HiveShelf',
      });
      expect(logger.error).not.toHaveBeenCalled();

      expect(await register.register(registration)).toEqual({
        code: 'REGISTRATION_RECEIVED',
      });
      expect(pending).toHaveLength(1);
      const user = await observer.user.findUniqueOrThrow({
        where: { email: registration.email },
      });
      fixture.get<UserRegisteredPublisher>(USER_REGISTERED_PUBLISHER).publish({
        type: USER_REGISTERED_EVENT,
        payload: { userId: user.id, locale },
      });
      await waitForHandlers(2);

      expect(send).toHaveBeenCalledTimes(1);
      expect(email.outbox).toHaveLength(1);
      expect(
        await observer.emailVerificationToken.count({
          where: { userId: user.id },
        }),
      ).toBe(1);
    },
  );

  it('preserves committed user, role and token when the adapter fails and does not leak provider details', async () => {
    const registration = input();
    const providerSecret = 'private-provider-response';
    let rawToken = '';
    const send = vi.spyOn(email, 'send').mockImplementation(async (message) => {
      if (message.template === 'verify-email') {
        rawToken =
          new URLSearchParams(
            new URL(message.data.verificationUrl).hash.slice(1),
          ).get('token') ?? '';
      }
      throw new Error(`${providerSecret} ${rawToken} ${registration.email}`);
    });

    expect(await fixture.get(RegisterService).register(registration)).toEqual({
      code: 'REGISTRATION_RECEIVED',
    });
    await waitForHandlers(1);

    const user = await observer.user.findUniqueOrThrow({
      where: { email: registration.email },
      include: { userRoles: { include: { role: true } } },
    });
    expect(user.status).toBe('UNVERIFIED');
    expect(user.emailVerifiedAt).toBeNull();
    expect(user.userRoles.map(({ role }) => role.code)).toEqual(['READER']);
    expect(rawToken).not.toBe('');
    const stored = await observer.emailVerificationToken.findUniqueOrThrow({
      where: { tokenHash: new EmailVerificationTokenService().hash(rawToken) },
    });
    expect(stored.userId).toBe(user.id);
    expect(stored.usedAt).toBeNull();
    expect(stored.revokedAt).toBeNull();
    expect(send).toHaveBeenCalledTimes(1);
    expect(email.outbox).toHaveLength(0);
    expect(logger.error).toHaveBeenCalledExactlyOnceWith(
      { code: 'EMAIL_VERIFICATION_SEND_FAILED', userId: user.id },
      'Verification email delivery failed',
    );
    const logs = JSON.stringify(logger.error.mock.calls);
    for (const secret of [providerSecret, rawToken, registration.email])
      expect(logs).not.toContain(secret);
  });
});
