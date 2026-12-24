import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.ts';
import { EmailVerificationService } from './email-verification.service.ts';
import { EMAIL_SERVICE, type EmailService } from '../email/email.service.ts';
import { ConfigService } from '@nestjs/config';
import { Env } from '../config/env.schema.ts';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { buildEmailVerificationUrl } from './email-verification-url.ts';
import { EMAIL_VERIFICATION_TOKEN_TTL_MS } from './email-verification-token.service.ts';

@Injectable()
export class ResendVerificationService {
  constructor(
    @Inject(PrismaService)
    private readonly prisma: PrismaService,
    @Inject(EmailVerificationService)
    private readonly verification: EmailVerificationService,
    @Inject(EMAIL_SERVICE)
    private readonly email: EmailService,
    @Inject(ConfigService)
    private readonly config: ConfigService<Env, true>,
    @InjectPinoLogger(ResendVerificationService.name)
    private readonly logger: PinoLogger,
  ) {}

  request(email: string): void {
    void Promise.resolve()
      .then(() => this.deliver(email))
      .catch(() => {
        this.logger.error(
          { code: 'EMAIL_VERIFICATION_RESEND_FAILED' },
          'Verification email resend failed',
        );
      });
  }

  private async deliver(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (!user) return;

    const recipient = await this.verification.issueForUser(user.id, 'resend');

    if (!recipient) return;

    const verificationUrl = buildEmailVerificationUrl(
      this.config.get('APP_URL', { infer: true }),
      recipient.token,
      recipient.locale,
    );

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
  }
}
