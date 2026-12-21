import { Prisma } from '../generated/prisma/client.ts';
import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.ts';
import { PasswordHasherService } from './password-hasher.service.ts';
import {
  USER_REGISTERED_EVENT,
  USER_REGISTERED_PUBLISHER,
  type UserRegisteredPublisher,
} from './events/user-registered.event.ts';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import {
  type Language,
  RegisterRequestSchema,
  type RegisterResponse,
  Role,
} from '@hiveshelf/shared';

function isEmailUniqueViolation(error: unknown): boolean {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== 'P2002'
  ) {
    return false;
  }

  // Metadata of adapter-bg is using in project
  const adapterError = error.meta?.driverAdapterError as
    | {
        cause?: {
          kind?: string;
          table?: string;
          constraint?: {
            index?: string;
          };
        };
      }
    | undefined;

  const cause = adapterError?.cause;

  return (
    cause?.kind === 'UniqueConstraintViolation' &&
    cause.table === 'users' &&
    cause.constraint?.index === 'users_email_key'
  );
}

@Injectable()
export class RegisterService {
  constructor(
    @Inject(PrismaService)
    private readonly prisma: PrismaService,
    @Inject(PasswordHasherService)
    private readonly passwordHasher: PasswordHasherService,
    @Inject(USER_REGISTERED_PUBLISHER)
    private readonly publisher: UserRegisteredPublisher,
    @InjectPinoLogger(RegisterService.name)
    private readonly logger: PinoLogger,
  ) {}

  async register(input: unknown): Promise<RegisterResponse> {
    const request = RegisterRequestSchema.parse(input);

    // Performed for all valid requests, including existing emails
    // Don't hold transaction during hashing
    const passwordHash = await this.passwordHasher.hash(request.password);

    let user: {
      id: string;
      uiLocale: Language;
    };

    try {
      user = await this.prisma.$transaction(async (tx) =>
        tx.user.create({
          data: {
            email: request.email,
            displayName: request.displayName,
            passwordHash,
            status: 'UNVERIFIED',
            uiLocale: request.uiLocale,
            userRoles: {
              create: {
                role: {
                  connect: { code: Role.READER },
                },
              },
            },
          },
          select: {
            id: true,
            uiLocale: true,
          },
        }),
      );
    } catch (error: unknown) {
      if (isEmailUniqueViolation(error)) {
        return {
          code: 'REGISTRATION_RECEIVED',
        };
      }

      // Don't forward original Prisma error as they may contain query data
      this.logger.error(
        { code: 'REGISTRATION_PERSISTENCE_FAILED' },
        'Registration persistence failed',
      );

      throw new ServiceUnavailableException(
        'Registration is temporarily unavailable',
      );
    }

    try {
      this.publisher.publish({
        type: USER_REGISTERED_EVENT,
        payload: {
          userId: user.id,
          locale: user.uiLocale,
        },
      });
    } catch {
      // Protect committed results if publisher has synchronization error.
      this.logger.error(
        {
          code: 'USER_REGISTERED_DISPATCH_FAILED',
          userId: user.id,
        },
        'User registered dispatch failed',
      );
    }

    return { code: 'REGISTRATION_RECEIVED' };
  }
}
