import { ConfigService } from '@nestjs/config';
import type { PinoLogger } from 'nestjs-pino';
import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../../config/env.schema.ts';
import { InMemoryEmailService } from '../../email/in-memory-email.service.ts';
import { TemplateRenderer } from '../../email/template-renderer.ts';
import type { EmailVerificationService } from '../email-verification.service.ts';
import { SendVerificationEmailHandler } from './send-verification-email.handler.ts';
import {
  USER_REGISTERED_EVENT,
  type UserRegisteredEvent,
} from './user-registered.event.ts';

type Recipient = NonNullable<
  Awaited<ReturnType<EmailVerificationService['issueForUser']>>
>;

const recipient: Recipient = {
  userId: 'user-id',
  email: 'reader@example.com',
  displayName: 'Reader',
  locale: 'vi',
  token: 'secret-verification-token',
  expiresAt: new Date('2030-01-02T00:00:00Z'),
};

const event: UserRegisteredEvent = {
  type: USER_REGISTERED_EVENT,
  payload: { userId: recipient.userId, locale: 'en' },
};

function setup() {
  const issueForUser = vi
    .fn<EmailVerificationService['issueForUser']>()
    .mockResolvedValue(recipient);
  const email = new InMemoryEmailService(new TemplateRenderer());
  const send = vi.spyOn(email, 'send').mockResolvedValue(undefined);
  const logger = { error: vi.fn() };
  const handler = new SendVerificationEmailHandler(
    { issueForUser } as unknown as EmailVerificationService,
    email,
    new ConfigService<Env, true>({ APP_URL: 'https://web.hiveshelf.example' }),
    logger as unknown as PinoLogger,
  );
  return { handler, issueForUser, send, logger };
}

describe('SendVerificationEmailHandler', () => {
  it.each(['vi', 'en'] as const)(
    'sends %s email using current database recipient data and configured web origin',
    async (locale) => {
      const { handler, issueForUser, send, logger } = setup();
      issueForUser.mockResolvedValue({ ...recipient, locale });

      await handler.handle({
        ...event,
        payload: { ...event.payload, locale: locale === 'vi' ? 'en' : 'vi' },
      });

      expect(issueForUser).toHaveBeenCalledExactlyOnceWith(
        recipient.userId,
        'registration',
      );
      expect(send).toHaveBeenCalledExactlyOnceWith({
        template: 'verify-email',
        to: recipient.email,
        locale,
        data: {
          name: recipient.displayName,
          verificationUrl: `https://web.hiveshelf.example/${locale}/verify-email#token=${recipient.token}`,
          expiresInHours: 24,
        },
      });
      expect(handler.name).toBe('send-verification-email');
      expect(logger.error).not.toHaveBeenCalled();
    },
  );

  it('does not send when issuance is skipped for a duplicate event or ineligible account', async () => {
    const { handler, issueForUser, send, logger } = setup();
    issueForUser.mockResolvedValue(null);

    await handler.handle(event);

    expect(send).not.toHaveBeenCalled();
    expect(logger.error).not.toHaveBeenCalled();
  });

  it.each(['sync', 'async'] as const)(
    'isolates a %s adapter failure and logs only safe fields',
    async (mode) => {
      const { handler, send, logger } = setup();
      const failure = new Error(
        `provider-secret ${recipient.token} ${recipient.email}`,
      );
      if (mode === 'sync')
        send.mockImplementation(() => {
          throw failure;
        });
      else send.mockRejectedValue(failure);

      await expect(handler.handle(event)).resolves.toBeUndefined();

      expect(send).toHaveBeenCalledTimes(1);
      expect(logger.error).toHaveBeenCalledExactlyOnceWith(
        { code: 'EMAIL_VERIFICATION_SEND_FAILED', userId: recipient.userId },
        'Verification email delivery failed',
      );
      const output = JSON.stringify(logger.error.mock.calls);
      for (const secret of [
        recipient.token,
        recipient.email,
        'provider-secret',
        'https://',
      ]) {
        expect(output).not.toContain(secret);
      }
    },
  );

  it('propagates issuance failures to the publisher without sending email', async () => {
    const { handler, issueForUser, send, logger } = setup();
    const failure = new Error('Database unavailable');
    issueForUser.mockRejectedValue(failure);

    await expect(handler.handle(event)).rejects.toBe(failure);

    expect(send).not.toHaveBeenCalled();
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('waits for token issuance to finish before invoking the adapter', async () => {
    const { handler, issueForUser, send } = setup();
    let resolve!: (result: Recipient) => void;
    issueForUser.mockReturnValue(
      new Promise((complete) => {
        resolve = complete;
      }),
    );

    const pending = handler.handle(event);
    await Promise.resolve();
    expect(send).not.toHaveBeenCalled();

    resolve(recipient);
    await pending;
    expect(send).toHaveBeenCalledTimes(1);
  });
});
