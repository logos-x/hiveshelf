import { Inject, Injectable } from '@nestjs/common';
import {
  UserRegisteredEvent,
  UserRegisteredHandler,
} from './user-registered.event.ts';
import { EmailVerificationService } from '../email-verification.service.ts';
import { EMAIL_SERVICE, type EmailService } from '../../email/email.service.ts';
import { ConfigService } from '@nestjs/config';
import { Env } from '../../config/env.schema.ts';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { buildEmailVerificationUrl } from '../email-verification-url.ts';
import { EMAIL_VERIFICATION_TOKEN_TTL_MS } from '../email-verification-token.service.ts';

@Injectable()
export class SendVerificationEmailHandler implements UserRegisteredHandler {
  readonly name = 'send-verification-email';

  constructor(
    @Inject(EmailVerificationService)
    private readonly verification: EmailVerificationService,
    @Inject(EMAIL_SERVICE)
    private readonly email: EmailService,
    @Inject(ConfigService)
    private readonly config: ConfigService<Env, true>,
    @InjectPinoLogger(SendVerificationEmailHandler.name)
    private readonly logger: PinoLogger,
  ) {}

  async handle(event: UserRegisteredEvent): Promise<void> {
    const recipient = await this.verification.issueForUser(
      event.payload.userId,
      'registration',
    );

    if (!recipient) return;

    const verificationUrl = buildEmailVerificationUrl(
      this.config.get('APP_URL', { infer: true }),
      recipient.token,
      recipient.locale,
    );

    try {
      await this.email.send({
        template: 'verify-email',
        to: recipient.email,
        locale: recipient.locale,
        data: {
          name: recipient.displayName,
          verificationUrl,
          expiresInHours: EMAIL_VERIFICATION_TOKEN_TTL_MS / (60 * 60 * 1000),
        },
      });
    } catch {
      this.logger.error(
        {
          code: 'EMAIL_VERIFICATION_SEND_FAILED',
          userId: recipient.userId,
        },
        'Verification email delivery failed',
      );
    }
  }
}
