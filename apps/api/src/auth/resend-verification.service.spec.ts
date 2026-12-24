import { ConfigService } from '@nestjs/config';
import type { PinoLogger } from 'nestjs-pino';
import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../config/env.schema.ts';
import { InMemoryEmailService } from '../email/in-memory-email.service.ts';
import { TemplateRenderer } from '../email/template-renderer.ts';
import type { PrismaService } from '../prisma/prisma.service.ts';
import type { EmailVerificationService } from './email-verification.service.ts';
import { ResendVerificationService } from './resend-verification.service.ts';

const recipient = {
  userId: 'user-id',
  email: 'reader@example.com',
  displayName: 'Reader',
  locale: 'en' as const,
  token: 'private-token',
  expiresAt: new Date('2030-01-01'),
};

function setup() {
  const findUnique = vi
    .fn<() => Promise<{ id: string } | null>>()
    .mockResolvedValue({ id: recipient.userId });
  const issueForUser = vi
    .fn<EmailVerificationService['issueForUser']>()
    .mockResolvedValue(recipient);
  const email = new InMemoryEmailService(new TemplateRenderer());
  const send = vi.spyOn(email, 'send').mockResolvedValue(undefined);
  const logger = { error: vi.fn() };
  const service = new ResendVerificationService(
    { user: { findUnique } } as unknown as PrismaService,
    { issueForUser } as unknown as EmailVerificationService,
    email,
    new ConfigService<Env, true>({ APP_URL: 'https://web.example' }),
    logger as unknown as PinoLogger,
  );
  return { service, findUnique, issueForUser, send, logger };
}

// Drain the in-process job with already-settled mocked dependencies.
function flushJob() {
  return new Promise<void>((resolve) => setImmediate(resolve));
}

describe('ResendVerificationService', () => {
  it('returns before looking up the account and sends using database recipient data', async () => {
    const { service, findUnique, issueForUser, send, logger } = setup();

    expect(service.request(recipient.email)).toBeUndefined();
    expect(findUnique).not.toHaveBeenCalled();
    await flushJob();

    expect(findUnique).toHaveBeenCalledExactlyOnceWith({
      where: { email: recipient.email },
      select: { id: true },
    });
    expect(issueForUser).toHaveBeenCalledExactlyOnceWith(
      recipient.userId,
      'resend',
    );
    expect(send).toHaveBeenCalledExactlyOnceWith({
      template: 'verify-email',
      to: recipient.email,
      locale: 'en',
      data: {
        name: 'Reader',
        verificationUrl:
          'https://web.example/en/verify-email#token=private-token',
        expiresInHours: 24,
      },
    });
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('silently skips unknown email', async () => {
    const { service, findUnique, issueForUser, send, logger } = setup();
    findUnique.mockResolvedValue(null);
    service.request('unknown@example.com');
    await flushJob();
    expect(issueForUser).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('silently skips an ineligible account or exhausted account quota', async () => {
    const { service, issueForUser, send, logger } = setup();
    issueForUser.mockResolvedValue(null);
    service.request(recipient.email);
    await flushJob();
    expect(send).not.toHaveBeenCalled();
    expect(logger.error).not.toHaveBeenCalled();
  });

  it.each(['lookup', 'issuance', 'adapter'] as const)(
    'catches %s failures without leaking email, token or provider errors',
    async (stage) => {
      const { service, findUnique, issueForUser, send, logger } = setup();
      const failure = new Error(
        `provider-private ${recipient.email} ${recipient.token}`,
      );
      if (stage === 'lookup') findUnique.mockRejectedValue(failure);
      if (stage === 'issuance') issueForUser.mockRejectedValue(failure);
      if (stage === 'adapter') send.mockRejectedValue(failure);

      expect(service.request(recipient.email)).toBeUndefined();
      await flushJob();

      expect(logger.error).toHaveBeenCalledExactlyOnceWith(
        { code: 'EMAIL_VERIFICATION_RESEND_FAILED' },
        'Verification email resend failed',
      );
      if (stage !== 'adapter') expect(send).not.toHaveBeenCalled();
      else expect(send).toHaveBeenCalledTimes(1);
      const output = JSON.stringify(logger.error.mock.calls);
      for (const secret of [
        recipient.email,
        recipient.token,
        'provider-private',
      ])
        expect(output).not.toContain(secret);
    },
  );

  it('does not await a pending email adapter or retry it', async () => {
    const { service, send, logger } = setup();
    let complete!: () => void;
    send.mockReturnValue(
      new Promise<void>((resolve) => {
        complete = resolve;
      }),
    );
    expect(service.request(recipient.email)).toBeUndefined();
    await flushJob();
    expect(send).toHaveBeenCalledTimes(1);
    complete();
    await flushJob();
    expect(logger.error).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledTimes(1);
  });
});
