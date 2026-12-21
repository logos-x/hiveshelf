import { type ExecutionContext, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import type { Env } from '../config/env.schema.js';
import { AuthOriginGuard } from './auth-origin.guard.js';

const WEB_ORIGIN = 'https://web.example.test';

function createGuard() {
  const config = new ConfigService<Env, true>({
    WEB_ORIGIN: `http://localhost:3000, ${WEB_ORIGIN}`,
  });

  return new AuthOriginGuard(config);
}

function createContext(
  method: string,
  headers: Record<string, string> = {},
): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ method, headers }),
    }),
  } as unknown as ExecutionContext;
}

describe('AuthOriginGuard', () => {
  it.each(['GET', 'HEAD', 'OPTIONS'])('allows %s without Origin', (method) => {
    expect(createGuard().canActivate(createContext(method))).toBe(true);
  });

  describe.each(['POST', 'PUT', 'PATCH', 'DELETE'])('%s requests', (method) => {
    it.each([WEB_ORIGIN, 'http://localhost:3000'])(
      'allows the configured origin %s',
      (origin) => {
        expect(
          createGuard().canActivate(createContext(method, { origin })),
        ).toBe(true);
      },
    );

    it.each([
      undefined,
      '',
      'null',
      'https://attacker.example',
      'https://web.example.test.attacker.example',
      'http://web.example.test',
      'https://web.example.test:8443',
      'https://web.example.test/',
      `${WEB_ORIGIN}, https://attacker.example`,
    ])('rejects origin %s', (origin) => {
      const headers: Record<string, string> =
        origin === undefined ? {} : { origin };

      expect(() =>
        createGuard().canActivate(createContext(method, headers)),
      ).toThrow(ForbiddenException);
    });

    it('rejects a missing Origin despite forwarded headers', () => {
      expect(() =>
        createGuard().canActivate(
          createContext(method, {
            'x-forwarded-origin': WEB_ORIGIN,
            referer: `${WEB_ORIGIN}/login`,
          }),
        ),
      ).toThrow(ForbiddenException);
    });

    it('rejects a wrong Origin despite an allowed forwarded origin', () => {
      expect(() =>
        createGuard().canActivate(
          createContext(method, {
            origin: 'https://attacker.example',
            'x-forwarded-origin': WEB_ORIGIN,
          }),
        ),
      ).toThrow(ForbiddenException);
    });
  });
});
