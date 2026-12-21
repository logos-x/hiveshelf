import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.ts';
import { AuthController } from './auth.controller.ts';
import { AuthOriginGuard } from '../common/auth-origin.guard.ts';
import { PasswordHasherService } from './password-hasher.service.ts';
import { RegisterService } from './register.service.ts';
import {
  USER_REGISTERED_HANDLERS,
  USER_REGISTERED_PUBLISHER,
} from './events/user-registered.event.ts';
import { InProcessUserRegisteredPublisher } from './events/in-process-user-registered.publisher.ts';

@Module({
  imports: [PrismaModule],
  controllers: [AuthController],
  providers: [
    AuthOriginGuard,
    PasswordHasherService,
    RegisterService,
    {
      provide: USER_REGISTERED_HANDLERS,
      useValue: [],
    },
    {
      provide: USER_REGISTERED_PUBLISHER,
      useClass: InProcessUserRegisteredPublisher,
    },
  ],
})
export class AuthModule {}
