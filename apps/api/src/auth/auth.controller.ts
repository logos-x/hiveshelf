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
} from '@hiveshelf/shared';
import { ZodError } from 'zod';
import { AppException } from '../common/app.exception.ts';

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
}
