import { afterEach, describe, expect, it, vi } from 'vitest';
import { EmailVerificationTokenService } from './email-verification-token.service.ts';

describe('EmailVerificationTokenService', () => {
  const service = new EmailVerificationTokenService();

  afterEach(() => {
    vi.useRealTimers();
  });

  it('hashes a known input using SHA-256', () => {
    expect(service.hash('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('issues a URL-safe token containing 32 random bytes', () => {
    const { token } = service.issue();

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(token, 'base64url')).toHaveLength(32);
  });

  it('issues a fresh token for each request', () => {
    const first = service.issue();
    const second = service.issue();

    expect(first.token).not.toBe(second.token);
    expect(first.tokenHash).not.toBe(second.tokenHash);
  });

  it('returns the SHA-256 hex hash of the issued token', () => {
    const { token, tokenHash } = service.issue();

    expect(tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(tokenHash).toBe(service.hash(token));
    expect(tokenHash).not.toBe(token);
  });

  it('expires exactly 24 hours after the supplied time without mutating it', () => {
    const now = new Date('2026-12-23T10:15:30.123Z');
    const originalTime = now.getTime();

    const { expiresAt } = service.issue(now);

    expect(expiresAt.toISOString()).toBe('2026-12-24T10:15:30.123Z');
    expect(now.getTime()).toBe(originalTime);
    expect(expiresAt).not.toBe(now);
  });

  it('uses the current time when no time is supplied', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-31T23:30:00.000Z'));

    const { expiresAt } = service.issue();

    expect(expiresAt.toISOString()).toBe('2027-01-01T23:30:00.000Z');
  });
});
