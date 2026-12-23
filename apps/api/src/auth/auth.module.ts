import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.ts';
import { AuthController } from './auth.controller.ts';
import { AuthOriginGuard } from '../common/auth-origin.guard.ts';
import { PasswordHasherService } from './password-hasher.service.ts';
import { RegisterService } from './register.service.ts';
import {
  USER_REGISTERED_HANDLERS,
  USER_REGISTERED_PUBLISHER,
  type UserRegisteredHandler,
} from './events/user-registered.event.ts';
import { InProcessUserRegisteredPublisher } from './events/in-process-user-registered.publisher.ts';
import { EmailVerificationTokenService } from './email-verification-token.service.ts';
import { EmailVerificationService } from './email-verification.service.ts';
import { EmailModule } from '../email/email.module.ts';
import { SendVerificationEmailHandler } from './events/send-verification-email.handler.ts';
import { ResendVerificationService } from './resend-verification.service.ts';

@Module({
  imports: [PrismaModule, EmailModule],
  controllers: [AuthController],
  providers: [
    AuthOriginGuard,
    PasswordHasherService,
    RegisterService,
    {
      provide: USER_REGISTERED_HANDLERS,
      inject: [SendVerificationEmailHandler],
      useFactory: (
        handler: SendVerificationEmailHandler,
      ): readonly UserRegisteredHandler[] => [handler],
    },
    {
      provide: USER_REGISTERED_PUBLISHER,
      useClass: InProcessUserRegisteredPublisher,
    },
    EmailVerificationTokenService,
    EmailVerificationService,
    SendVerificationEmailHandler,
    ResendVerificationService,
  ],
})
export class AuthModule {}
