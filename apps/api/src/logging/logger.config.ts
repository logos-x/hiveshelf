import { Params } from 'nestjs-pino';
import { randomUUID } from 'node:crypto';

const SECRET_FIELDS = [
  'password',
  'currentPassword',
  'newPassword',
  'confirmPassword',
  'passwordConfirmation',
  'newPasswordConfirmation',
  'token',
  'authToken',
  'accessToken',
  'refreshToken',
  'idToken',
  'resetToken',
  'passwordResetToken',
  'verificationToken',
  'emailVerificationToken',
  'access_token',
  'refresh_token',
  'id_token',
  'reset_token',
];

export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-api-key"]',
  'res.headers["set-cookie"]',

  ...SECRET_FIELDS.flatMap((field) => [
    field,
    `*.${field}`,
    `req.body.${field}`,
    `req.body.*.${field}`,
    `req.query.${field}`,
    `req.params.${field}`,
  ]),
];

const SAFE_ID = /^[\w-]{8,128}$/;

function stripQueryAndFragment(value: string): string {
  return value.split(/[?#]/, 1)[0] ?? '';
}

function serializeRequestForLog(
  req: Record<string, unknown>,
): Record<string, unknown> {
  const serialized = { ...req };

  for (const field of ['url', 'originalUrl']) {
    const value = serialized[field];

    if (typeof value === 'string')
      serialized[field] = stripQueryAndFragment(value);
  }

  const headers = serialized.headers;

  if (
    typeof headers === 'object' &&
    headers !== null &&
    !Array.isArray(headers)
  ) {
    const safeHeaders = {
      ...(headers as Record<string, unknown>),
    };

    for (const field of ['referer', 'referrer']) {
      const value = safeHeaders[field];

      if (typeof value === 'string')
        safeHeaders[field] = stripQueryAndFragment(value);
    }

    serialized.headers = safeHeaders;
  }

  return serialized;
}

export function buildLoggerParams(opts: {
  isProd: boolean;
  level: string;
}): Params {
  return {
    pinoHttp: {
      level: opts.level,

      serializers: {
        req: serializeRequestForLog,
      },

      genReqId: (req, res) => {
        const incoming = req.headers['x-request-id'];
        const id =
          typeof incoming === 'string' && SAFE_ID.test(incoming)
            ? incoming
            : randomUUID();
        res.setHeader('x-request-id', id);
        return id;
      },
      redact: { paths: REDACT_PATHS, censor: '[REDACTED]' },
      transport: opts.isProd
        ? undefined
        : {
            target: 'pino-pretty',
            options: { singleLine: true, colorize: true },
          },
      autoLogging: {
        ignore: (req) => req.url?.split('?')[0] === '/health/live',
      },
    },
  };
}
