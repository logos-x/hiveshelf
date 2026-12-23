import { Language } from '@hiveshelf/shared';

export function buildEmailVerificationUrl(
  appUrl: string,
  token: string,
  locale?: Language,
): string {
  const resolvedLocale = locale === 'en' ? 'en' : 'vi';
  const url = new URL(`/${resolvedLocale}/verify-email`, appUrl);

  url.hash = new URLSearchParams({ token }).toString();

  return url.toString();
}
