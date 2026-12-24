import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { EmailVerificationService } from '../src/auth/email-verification.service.ts';
import { EmailVerificationTokenService } from '../src/auth/email-verification-token.service.ts';
import type { Env } from '../src/config/env.schema.ts';
import type { UserStatus } from '../src/generated/prisma/client.ts';
import { PrismaService } from '../src/prisma/prisma.service.ts';

let prisma: PrismaService;
let service: EmailVerificationService;
const tokens = new EmailVerificationTokenService();

async function createVerification() {
  const user = await createUser();
  const issued = await service.issueForUser(user.id, 'registration');
  if (!issued) throw new Error('Expected a verification token');
  const where = { tokenHash: tokens.hash(issued.token) };
  return { user, issued, where };
}

beforeAll(async () => {
  prisma = new PrismaService(
    new ConfigService<Env, true>({
      DATABASE_URL: inject('testDatabaseUrl'),
    }),
  );
  await prisma.$connect();
  service = new EmailVerificationService(prisma, tokens);
});

afterAll(async () => {
  await prisma?.$disconnect();
});

function createUser(
  status: UserStatus = 'UNVERIFIED',
  emailVerifiedAt: Date | null = null,
) {
  return prisma.user.create({
    data: {
      email: `${randomUUID()}@example.com`,
      passwordHash: 'unused-in-token-service-tests',
      displayName: 'Verification Reader',
      uiLocale: 'en',
      status,
      emailVerifiedAt,
    },
  });
}

describe('EmailVerificationService.verify', () => {
  it('consumes a valid token and activates an unverified user atomically', async () => {
    const { user, issued, where } = await createVerification();

    expect(await service.verify(issued.token)).toEqual({
      code: 'EMAIL_VERIFIED',
    });

    const stored = await prisma.emailVerificationToken.findUniqueOrThrow({
      where,
    });
    const updated = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
    });
    expect(stored.usedAt).toBeInstanceOf(Date);
    expect(stored.revokedAt).toBeNull();
    expect(updated.emailVerifiedAt).toEqual(stored.usedAt);
    expect(updated.status).toBe('ACTIVE');
    expect(updated).toMatchObject({
      email: user.email,
      passwordHash: user.passwordHash,
      displayName: user.displayName,
      uiLocale: user.uiLocale,
    });
  });

  it('rejects an unknown token without changing existing data', async () => {
    const { user, where } = await createVerification();
    const before = await prisma.emailVerificationToken.findUniqueOrThrow({
      where,
    });

    expect(await service.verify(tokens.issue().token)).toEqual({
      code: 'VERIFICATION_TOKEN_INVALID',
    });
    expect(
      await prisma.emailVerificationToken.findUniqueOrThrow({ where }),
    ).toEqual(before);
    expect(
      await prisma.user.findUniqueOrThrow({ where: { id: user.id } }),
    ).toEqual(user);
  });

  it('rejects an expired token without consuming it or changing the user', async () => {
    const { user, issued, where } = await createVerification();
    const before = await prisma.emailVerificationToken.update({
      where,
      data: { expiresAt: new Date('2000-01-01T00:00:00.000Z') },
    });

    expect(await service.verify(issued.token)).toEqual({
      code: 'VERIFICATION_TOKEN_EXPIRED',
    });
    expect(
      await prisma.emailVerificationToken.findUniqueOrThrow({ where }),
    ).toEqual(before);
    expect(
      await prisma.user.findUniqueOrThrow({ where: { id: user.id } }),
    ).toEqual(user);
  });

  it('rejects a used token without changing the original verification timestamps', async () => {
    const { user, issued, where } = await createVerification();
    expect(await service.verify(issued.token)).toEqual({
      code: 'EMAIL_VERIFIED',
    });
    const beforeToken = await prisma.emailVerificationToken.findUniqueOrThrow({
      where,
    });
    const beforeUser = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
    });

    expect(await service.verify(issued.token)).toEqual({
      code: 'VERIFICATION_TOKEN_USED',
    });
    expect(
      await prisma.emailVerificationToken.findUniqueOrThrow({ where }),
    ).toEqual(beforeToken);
    expect(
      await prisma.user.findUniqueOrThrow({ where: { id: user.id } }),
    ).toEqual(beforeUser);
  });

  it('rejects a token revoked by resend and allows the replacement to verify', async () => {
    const { user, issued, where } = await createVerification();
    const replacement = await service.issueForUser(user.id, 'resend');
    if (!replacement) throw new Error('Expected a replacement token');
    const before = await prisma.emailVerificationToken.findUniqueOrThrow({
      where,
    });

    expect(await service.verify(issued.token)).toEqual({
      code: 'VERIFICATION_TOKEN_REVOKED',
    });
    expect(
      await prisma.emailVerificationToken.findUniqueOrThrow({ where }),
    ).toEqual(before);
    expect(
      await prisma.user.findUniqueOrThrow({ where: { id: user.id } }),
    ).toEqual(user);
    expect(await service.verify(replacement.token)).toEqual({
      code: 'EMAIL_VERIFIED',
    });
  });

  it('allows exactly one of two concurrent verification requests to succeed', async () => {
    const { user, issued, where } = await createVerification();

    const results = await Promise.all([
      service.verify(issued.token),
      service.verify(issued.token),
    ]);

    expect(results.map((result) => result.code).sort()).toEqual([
      'EMAIL_VERIFIED',
      'VERIFICATION_TOKEN_USED',
    ]);
    const stored = await prisma.emailVerificationToken.findUniqueOrThrow({
      where,
    });
    const updated = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
    });
    expect(stored.usedAt).toBeInstanceOf(Date);
    expect(updated.emailVerifiedAt).toEqual(stored.usedAt);
    expect(updated.status).toBe('ACTIVE');
  });

  it.each(['LOCKED', 'BANNED', 'DELETED'] as const)(
    'verifies email while preserving the %s account status',
    async (status) => {
      const { user, issued, where } = await createVerification();
      await prisma.user.update({ where: { id: user.id }, data: { status } });

      expect(await service.verify(issued.token)).toEqual({
        code: 'EMAIL_VERIFIED',
      });

      const updated = await prisma.user.findUniqueOrThrow({
        where: { id: user.id },
      });
      const stored = await prisma.emailVerificationToken.findUniqueOrThrow({
        where,
      });
      expect(updated.status).toBe(status);
      expect(updated.emailVerifiedAt).toBeInstanceOf(Date);
      expect(updated.emailVerifiedAt).toEqual(stored.usedAt);
    },
  );

  it('preserves the original emailVerifiedAt of an already active account', async () => {
    const { user, issued, where } = await createVerification();
    const verifiedAt = new Date('2020-01-01T00:00:00.123Z');
    await prisma.user.update({
      where: { id: user.id },
      data: { status: 'ACTIVE', emailVerifiedAt: verifiedAt },
    });

    expect(await service.verify(issued.token)).toEqual({
      code: 'EMAIL_VERIFIED',
    });

    const updated = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
    });
    expect(updated.status).toBe('ACTIVE');
    expect(updated.emailVerifiedAt).toEqual(verifiedAt);
    expect(
      (await prisma.emailVerificationToken.findUniqueOrThrow({ where })).usedAt,
    ).toBeInstanceOf(Date);
  });

  it('keeps verification and concurrent resend consistent regardless of lock order', async () => {
    const { user, issued, where } = await createVerification();

    const [verified, replacement] = await Promise.all([
      service.verify(issued.token),
      service.issueForUser(user.id, 'resend'),
    ]);

    const updated = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
    });
    const original = await prisma.emailVerificationToken.findUniqueOrThrow({
      where,
    });
    const usable = await prisma.emailVerificationToken.findMany({
      where: {
        userId: user.id,
        usedAt: null,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
    });

    if (verified.code === 'EMAIL_VERIFIED') {
      expect(replacement).toBeNull();
      expect(updated.status).toBe('ACTIVE');
      expect(updated.emailVerifiedAt).toEqual(original.usedAt);
      expect(original.usedAt).toBeInstanceOf(Date);
      expect(original.revokedAt).toBeNull();
      expect(usable).toHaveLength(0);
    } else {
      expect(verified.code).toBe('VERIFICATION_TOKEN_REVOKED');
      expect(replacement).not.toBeNull();
      if (!replacement) throw new Error('Expected a replacement token');
      expect(updated.status).toBe('UNVERIFIED');
      expect(updated.emailVerifiedAt).toBeNull();
      expect(original.usedAt).toBeNull();
      expect(original.revokedAt).toBeInstanceOf(Date);
      expect(usable).toHaveLength(1);
      expect(usable[0]?.tokenHash).toBe(tokens.hash(replacement.token));
    }
  });
});

describe('EmailVerificationService issuance quota', () => {
  it('allows three tokens including registration, then preserves all rows when quota is exhausted', async () => {
    const user = await createUser();
    expect(await service.issueForUser(user.id, 'registration')).not.toBeNull();
    expect(await service.issueForUser(user.id, 'resend')).not.toBeNull();
    expect(await service.issueForUser(user.id, 'resend')).not.toBeNull();
    const before = await prisma.emailVerificationToken.findMany({
      where: { userId: user.id },
      orderBy: { id: 'asc' },
    });

    expect(await service.issueForUser(user.id, 'resend')).toBeNull();
    expect(
      await prisma.emailVerificationToken.findMany({
        where: { userId: user.id },
        orderBy: { id: 'asc' },
      }),
    ).toEqual(before);
    expect(
      before.filter((row) => row.revokedAt === null && row.usedAt === null),
    ).toHaveLength(1);
  });

  it('does not exceed the quota under concurrent resends', async () => {
    const user = await createUser();
    await service.issueForUser(user.id, 'registration');
    const results = await Promise.all(
      Array.from({ length: 6 }, () => service.issueForUser(user.id, 'resend')),
    );

    expect(results.filter((result) => result !== null)).toHaveLength(2);
    const rows = await prisma.emailVerificationToken.findMany({
      where: { userId: user.id },
    });
    expect(rows).toHaveLength(3);
    expect(
      rows.filter((row) => row.usedAt === null && row.revokedAt === null),
    ).toHaveLength(1);
  });

  it('counts used and revoked tokens toward the quota', async () => {
    const user = await createUser();
    await prisma.emailVerificationToken.createMany({
      data: [
        {
          userId: user.id,
          tokenHash: tokens.issue().tokenHash,
          expiresAt: new Date(Date.now() + 86400000),
          usedAt: new Date(),
        },
        {
          userId: user.id,
          tokenHash: tokens.issue().tokenHash,
          expiresAt: new Date(Date.now() + 86400000),
          revokedAt: new Date(),
        },
        {
          userId: user.id,
          tokenHash: tokens.issue().tokenHash,
          expiresAt: new Date(Date.now() + 86400000),
        },
      ],
    });
    expect(await service.issueForUser(user.id, 'resend')).toBeNull();
    expect(
      await prisma.emailVerificationToken.count({ where: { userId: user.id } }),
    ).toBe(3);
  });

  it('allows issuance after previous tokens fall outside the 15-minute window', async () => {
    const user = await createUser();
    await prisma.emailVerificationToken.createMany({
      data: Array.from({ length: 3 }, () => ({
        userId: user.id,
        tokenHash: tokens.issue().tokenHash,
        createdAt: new Date(Date.now() - 16 * 60 * 1000),
        expiresAt: new Date(Date.now() + 86400000),
      })),
    });

    expect(await service.issueForUser(user.id, 'resend')).not.toBeNull();
    const rows = await prisma.emailVerificationToken.findMany({
      where: { userId: user.id },
    });
    expect(rows).toHaveLength(4);
    expect(rows.filter((row) => row.revokedAt === null)).toHaveLength(1);
  });
});

describe('EmailVerificationService.issueForUser', () => {
  it('stores only the token hash and returns recipient data without changing the user', async () => {
    const user = await createUser();

    const issued = await service.issueForUser(user.id, 'registration');

    expect(issued).not.toBeNull();
    if (!issued) throw new Error('Expected an issued verification token');

    expect(issued).toMatchObject({
      userId: user.id,
      email: user.email,
      displayName: user.displayName,
      locale: 'en',
    });
    const rows = await prisma.emailVerificationToken.findMany({
      where: { userId: user.id },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      tokenHash: tokens.hash(issued.token),
      expiresAt: issued.expiresAt,
      usedAt: null,
      revokedAt: null,
    });
    expect(JSON.stringify(rows)).not.toContain(issued.token);
    expect(
      await prisma.user.findUniqueOrThrow({ where: { id: user.id } }),
    ).toEqual(user);
  });

  it('revokes the previous token when issuing a replacement', async () => {
    const user = await createUser();
    const first = await service.issueForUser(user.id, 'registration');
    const second = await service.issueForUser(user.id, 'resend');

    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    if (!first || !second) throw new Error('Expected both tokens to be issued');
    expect(first.token).not.toBe(second.token);

    const old = await prisma.emailVerificationToken.findUniqueOrThrow({
      where: { tokenHash: tokens.hash(first.token) },
    });
    const replacement = await prisma.emailVerificationToken.findUniqueOrThrow({
      where: { tokenHash: tokens.hash(second.token) },
    });
    expect(old.revokedAt).toBeInstanceOf(Date);
    expect(old.usedAt).toBeNull();
    expect(replacement.revokedAt).toBeNull();
    expect(replacement.usedAt).toBeNull();
  });

  it('ignores a duplicate registration event without touching the existing token', async () => {
    const user = await createUser();
    await service.issueForUser(user.id, 'registration');
    const before = await prisma.emailVerificationToken.findMany({
      where: { userId: user.id },
    });

    expect(await service.issueForUser(user.id, 'registration')).toBeNull();
    expect(
      await prisma.emailVerificationToken.findMany({
        where: { userId: user.id },
      }),
    ).toEqual(before);
  });

  it('issues only one token for concurrent registration events', async () => {
    const user = await createUser();
    const results = await Promise.all([
      service.issueForUser(user.id, 'registration'),
      service.issueForUser(user.id, 'registration'),
    ]);

    expect(results.filter((result) => result !== null)).toHaveLength(1);
    expect(results.filter((result) => result === null)).toHaveLength(1);
    expect(
      await prisma.emailVerificationToken.count({ where: { userId: user.id } }),
    ).toBe(1);
  });

  it('leaves only one usable token after concurrent resends', async () => {
    const user = await createUser();
    await service.issueForUser(user.id, 'registration');

    const results = await Promise.all([
      service.issueForUser(user.id, 'resend'),
      service.issueForUser(user.id, 'resend'),
    ]);

    expect(results.every((result) => result !== null)).toBe(true);
    const rows = await prisma.emailVerificationToken.findMany({
      where: { userId: user.id },
    });
    expect(rows).toHaveLength(3);
    const usable = rows.filter(
      (row) =>
        row.usedAt === null &&
        row.revokedAt === null &&
        row.expiresAt > new Date(),
    );
    expect(usable).toHaveLength(1);
    expect(rows.filter((row) => row.revokedAt !== null)).toHaveLength(2);
    expect(
      results.some(
        (result) =>
          result && tokens.hash(result.token) === usable[0]?.tokenHash,
      ),
    ).toBe(true);
  });

  it.each(['ACTIVE', 'LOCKED', 'BANNED', 'DELETED'] as const)(
    'does not issue tokens or modify a %s user',
    async (status) => {
      const user = await createUser(status);
      expect(await service.issueForUser(user.id, 'registration')).toBeNull();
      expect(await service.issueForUser(user.id, 'resend')).toBeNull();
      expect(
        await prisma.emailVerificationToken.count({
          where: { userId: user.id },
        }),
      ).toBe(0);
      expect(
        await prisma.user.findUniqueOrThrow({ where: { id: user.id } }),
      ).toEqual(user);
    },
  );

  it('does not issue a token when emailVerifiedAt is already set', async () => {
    const user = await createUser('UNVERIFIED', new Date());
    expect(await service.issueForUser(user.id, 'registration')).toBeNull();
    expect(await service.issueForUser(user.id, 'resend')).toBeNull();
    expect(
      await prisma.emailVerificationToken.count({ where: { userId: user.id } }),
    ).toBe(0);
    expect(
      await prisma.user.findUniqueOrThrow({ where: { id: user.id } }),
    ).toEqual(user);
  });

  it('returns null for a missing user', async () => {
    const userId = randomUUID();
    expect(await service.issueForUser(userId, 'registration')).toBeNull();
    expect(await service.issueForUser(userId, 'resend')).toBeNull();
  });

  it('rolls back revocation when storing the replacement token fails', async () => {
    const user = await createUser();
    await service.issueForUser(user.id, 'registration');
    const before = await prisma.emailVerificationToken.findMany({
      where: { userId: user.id },
    });
    const existing = before[0];
    if (!existing) throw new Error('Expected the initial token');

    // Force a real unique-constraint failure after the revocation update.
    const failingTokens = new EmailVerificationTokenService();
    vi.spyOn(failingTokens, 'issue').mockReturnValue({
      token: 'unused-test-token',
      tokenHash: existing.tokenHash,
      expiresAt: existing.expiresAt,
    });
    const failingService = new EmailVerificationService(prisma, failingTokens);

    await expect(
      failingService.issueForUser(user.id, 'resend'),
    ).rejects.toThrow();
    expect(
      await prisma.emailVerificationToken.findMany({
        where: { userId: user.id },
      }),
    ).toEqual(before);
  });
});
