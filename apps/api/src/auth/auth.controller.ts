import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  UseGuards,
} from '@nestjs/common';
import { RegisterService } from './register.service.ts';
import { AuthOriginGuard } from '../common/auth-origin.guard.ts';
import { AuthRateLimit } from '../common/auth-rate-limit.decorator.ts';
import {
  ApiErrorDetail,
  ERROR_CODES,
  REGISTER_VALIDATION_CODES,
  RegisterResponse,
  VerifyEmailRequestSchema,
  ResendVerificationRequestSchema,
  type VerifyEmailResponse,
  type ResendVerificationResponse,
} from '@hiveshelf/shared';
import { ZodError } from 'zod';
import { AppException } from '../common/app.exception.ts';
import { EmailVerificationService } from './email-verification.service.ts';
import { ResendVerificationService } from './resend-verification.service.ts';

const registerValidationCodes = new Set<string>(REGISTER_VALIDATION_CODES);

function toRegisterErrorDetails(error: ZodError): ApiErrorDetail[] {
  return error.issues.map((issue) => {
    const field = issue.path.join('.');
    const candidate: unknown =
      issue.code === 'custom' ? issue.params?.validationCode : issue.message;

    let code = 'INVALID_TYPE';

    if (issue.code === 'unrecognized_keys') {
      code = 'UNKNOWN_FIELD';
    } else if (
      typeof candidate === 'string' &&
      registerValidationCodes.has(candidate)
    ) {
      code = candidate;
    }

    return { field, code, message: code };
  });
}

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(RegisterService)
    private readonly registerService: RegisterService,
    @Inject(EmailVerificationService)
    private readonly verificationService: EmailVerificationService,
    @Inject(ResendVerificationService)
    private readonly resendVerificationService: ResendVerificationService,
  ) {}

  @Post('register')
  @HttpCode(HttpStatus.ACCEPTED)
  @UseGuards(AuthOriginGuard)
  @AuthRateLimit('register')
  async register(@Body() body: unknown): Promise<RegisterResponse> {
    try {
      return await this.registerService.register(body);
    } catch (error) {
      if (error instanceof ZodError) {
        throw new AppException(
          ERROR_CODES.VALIDATION_ERROR,
          'Validation failed',
          HttpStatus.BAD_REQUEST,
          toRegisterErrorDetails(error),
        );
      }

      throw error;
    }
  }

  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthOriginGuard)
  @AuthRateLimit('verify')
  async verifyEmail(@Body() body: unknown): Promise<VerifyEmailResponse> {
    const parsed = VerifyEmailRequestSchema.safeParse(body);

    if (!parsed.success) {
      throw new AppException(
        ERROR_CODES.VALIDATION_ERROR,
        'Validation failed',
        HttpStatus.BAD_REQUEST,
      );
    }

    return this.verificationService.verify(parsed.data.token);
  }

  @Post('resend-verification')
  @HttpCode(HttpStatus.ACCEPTED)
  @UseGuards(AuthOriginGuard)
  @AuthRateLimit('resend')
  resendVerification(@Body() body: unknown): ResendVerificationResponse {
    const parsed = ResendVerificationRequestSchema.safeParse(body);

    if (!parsed.success) {
      throw new AppException(
        ERROR_CODES.VALIDATION_ERROR,
        'Validation failed',
        HttpStatus.BAD_REQUEST,
      );
    }

    this.resendVerificationService.request(parsed.data.email);

    return {
      code: 'VERIFICATION_EMAIL_REQUEST_RECEIVED',
    };
  }
}
