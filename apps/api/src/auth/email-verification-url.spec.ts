import { Language } from '@hiveshelf/shared';
import { describe, expect, it } from 'vitest';
import { buildEmailVerificationUrl } from './email-verification-url.ts';

describe('buildEmailVerificationUrl', () => {
  it.each([Language.VI, Language.EN])(
    'links to the %s web confirmation page with the token only in the fragment',
    (locale) => {
      const token = 'sample-verification-token';
      const url = new URL(
        buildEmailVerificationUrl('https://hiveshelf.example', token, locale),
      );

      expect(url.origin).toBe('https://hiveshelf.example');
      expect(url.pathname).toBe(`/${locale}/verify-email`);
      expect(url.search).toBe('');
      expect(url.hash).toBe(`#token=${token}`);
      expect(new URLSearchParams(url.hash.slice(1)).get('token')).toBe(token);
      // This is the URL portion sent to the server when loading the page.
      url.hash = '';
      expect(url.toString()).not.toContain(token);
    },
  );

  it('defaults to Vietnamese when the locale is omitted', () => {
    expect(
      new URL(buildEmailVerificationUrl('https://hiveshelf.example', 'token'))
        .pathname,
    ).toBe('/vi/verify-email');
  });

  it('produces the same link with or without a trailing slash on APP_URL', () => {
    expect(
      buildEmailVerificationUrl(
        'https://hiveshelf.example/',
        'token',
        Language.EN,
      ),
    ).toBe(
      buildEmailVerificationUrl(
        'https://hiveshelf.example',
        'token',
        Language.EN,
      ),
    );
  });

  it('preserves the configured local origin and port', () => {
    const url = new URL(
      buildEmailVerificationUrl('http://localhost:3000', 'token', Language.VI),
    );

    expect(url.origin).toBe('http://localhost:3000');
    expect(url.pathname).toBe('/vi/verify-email');
  });

  it('encodes special characters so the token round-trips as one fragment parameter', () => {
    const token = 'a+b/c=d&e#f?g % tiếng Việt';
    const url = new URL(
      buildEmailVerificationUrl(
        'https://hiveshelf.example',
        token,
        Language.EN,
      ),
    );
    const params = new URLSearchParams(url.hash.slice(1));

    expect([...params.keys()]).toEqual(['token']);
    expect(params.get('token')).toBe(token);
    expect(url.search).toBe('');
    expect(url.pathname).toBe('/en/verify-email');
  });
});
