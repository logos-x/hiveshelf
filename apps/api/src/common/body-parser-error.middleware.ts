import type { ErrorRequestHandler } from 'express';
import { AppException } from './app.exception.ts';
import { ERROR_CODES } from '@hiveshelf/shared';

export const bodyParserErrorMiddleware: ErrorRequestHandler = (
  error: unknown,
  _req,
  _res,
  next,
) => {
  if (typeof error !== 'object' || error === null) {
    next(error);
    return;
  }

  const parserError = error as {
    type?: unknown;
    status?: unknown;
  };

  if (parserError.status === 400) {
    next(
      new AppException(
        ERROR_CODES.VALIDATION_ERROR,
        parserError.type === 'entity.parse.failed'
          ? 'Invalid JSON body'
          : 'Invalid request body',
        400,
      ),
    );
    return;
  }

  if (parserError.status === 413) {
    next(
      new AppException(
        ERROR_CODES.PAYLOAD_TOO_LARGE,
        'Request body is too large',
        413,
      ),
    );
    return;
  }

  if (parserError.status === 415) {
    next(
      new AppException(
        ERROR_CODES.HTTP_ERROR,
        'Unsupported request body encoding',
        415,
      ),
    );
    return;
  }

  next(error);
};
