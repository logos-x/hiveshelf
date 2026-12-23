import { Throttle } from '@nestjs/throttler';

const MINUTE = 60_000;

export const AUTH_RATE_LIMITS = {
  register: {
    limit: 3,
    ttl: 15 * MINUTE,
  },
  login: {
    limit: 5,
    ttl: MINUTE,
  },
  refresh: {
    limit: 30,
    ttl: MINUTE,
  },
  resend: {
    limit: 3,
    ttl: 15 * MINUTE,
  },
  forgot: {
    limit: 3,
    ttl: 15 * MINUTE,
  },
  reset: {
    limit: 5,
    ttl: 15 * MINUTE,
  },
  verify: {
    limit: 10,
    ttl: 15 * MINUTE,
  },
} as const;

export type AuthRateLimitAction = keyof typeof AUTH_RATE_LIMITS;

export function AuthRateLimit(action: AuthRateLimitAction): MethodDecorator {
  const policy = AUTH_RATE_LIMITS[action];

  return Throttle({
    default: {
      limit: policy.limit,
      ttl: policy.ttl,
      blockDuration: policy.ttl,
    },
  });
}
