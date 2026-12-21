import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { verify } from 'argon2';
import type { PinoLogger } from 'nestjs-pino';
import { afterAll, beforeAll, expect, inject, it, vi } from 'vitest';
import { PasswordHasherService } from '../src/auth/password-hasher.service.ts';
import { RegisterService } from '../src/auth/register.service.ts';
import type { Env } from '../src/config/env.schema.ts';
import { PrismaService } from '../src/prisma/prisma.service.ts';

let prisma: PrismaService;

beforeAll(async () => {
  const config = new ConfigService<Env, true>({
    DATABASE_URL: inject('testDatabaseUrl'),
  });

  prisma = new PrismaService(config);
  await prisma.$connect();
});

afterAll(async () => {
  await prisma?.$disconnect();
});

function createRegisterService() {
  const publish = vi.fn();
  const logger = { error: vi.fn() };

  const service = new RegisterService(
    prisma,
    new PasswordHasherService(),
    { publish },
    logger as unknown as PinoLogger,
  );

  return { service, publish };
}

function registrationInput(email: string, password = 'Reading123!') {
  return {
    email,
    displayName: 'Reader',
    password,
    confirmPassword: password,
    acceptTerms: true,
  };
}

it('registers an UNVERIFIED reader and publishes the registration event', async () => {
  const { service, publish } = createRegisterService();

  const email = `${randomUUID()}@example.com`;
  const password = 'Reading123!';

  const response = await service.register({
    email: ` ${email.toUpperCase()} `,
    displayName: 'Reader',
    password,
    confirmPassword: password,
    acceptTerms: true,
    uiLocale: 'en',
  });

  const user = await prisma.user.findUniqueOrThrow({
    where: { email },
    include: { userRoles: { include: { role: true } } },
  });

  expect(response).toEqual({ code: 'REGISTRATION_RECEIVED' });
  expect(user.status).toBe('UNVERIFIED');
  expect(user.emailVerifiedAt).toBeNull();
  expect(user.uiLocale).toBe('en');
  expect(user.userRoles.map(({ role }) => role.code)).toEqual(['READER']);
  expect(await verify(user.passwordHash, password)).toBe(true);

  expect(publish).toHaveBeenCalledExactlyOnceWith({
    type: 'user.registered',
    payload: { userId: user.id, locale: 'en' },
  });
});

it('returns the same response for an existing email without changing the account', async () => {
  const { service, publish } = createRegisterService();
  const email = `${randomUUID()}@example.com`;

  const originalResponse = await service.register(registrationInput(email));

  const before = await prisma.user.findUniqueOrThrow({
    where: { email },
    include: { userRoles: true },
  });

  const duplicateResponse = await service.register({
    ...registrationInput(` ${email.toUpperCase()} `, 'Different123!'),
    displayName: 'Other',
    uiLocale: 'en',
  });

  const users = await prisma.user.findMany({
    where: { email },
    include: { userRoles: true },
  });

  expect(originalResponse).toEqual({ code: 'REGISTRATION_RECEIVED' });
  expect(duplicateResponse).toEqual(originalResponse);
  expect(users).toEqual([before]);
  expect(publish).toHaveBeenCalledTimes(1);
});

it('creates one user and publishes one event for concurrent registrations', async () => {
  const { service, publish } = createRegisterService();
  const email = `${randomUUID()}@example.com`;

  const responses = await Promise.all([
    service.register(registrationInput(email)),
    service.register(
      registrationInput(` ${email.toUpperCase()} `, 'Concurrent123!'),
    ),
  ]);

  expect(responses).toEqual([
    { code: 'REGISTRATION_RECEIVED' },
    { code: 'REGISTRATION_RECEIVED' },
  ]);

  const users = await prisma.user.findMany({
    where: { email },
    include: { userRoles: { include: { role: true } } },
  });

  expect(users).toHaveLength(1);
  const [user] = users;

  expect(user?.userRoles.map(({ role }) => role.code)).toEqual(['READER']);
  expect(publish).toHaveBeenCalledExactlyOnceWith({
    type: 'user.registered',
    payload: { userId: user?.id, locale: user?.uiLocale },
  });
});
