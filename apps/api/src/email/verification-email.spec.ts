import { Language } from '@hiveshelf/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TemplateRenderer } from './template-renderer.ts';
import { InMemoryEmailService } from './in-memory-email.service.ts';
import { SmtpEmailService } from './smtp-email.service.ts';
import { BrevoEmailService } from './brevo-email.service.ts';

const smtp = vi.hoisted(() => ({ sendMail: vi.fn(), close: vi.fn() }));
vi.mock('nodemailer', () => ({
  default: { createTransport: vi.fn(() => smtp) },
}));

const data = {
  name: 'Reader',
  verificationUrl: 'https://hiveshelf.example/en/verify-email#token=test-token',
  expiresInHours: 12,
};

const cases = [
  {
    locale: Language.VI,
    subject: 'Xác thực email của bạn tại HiveShelf',
    greeting: 'Xin chào Reader,',
    duration: '12 giờ',
  },
  {
    locale: Language.EN,
    subject: 'Verify your email address for HiveShelf',
    greeting: 'Hello Reader,',
    duration: '12 hours',
  },
  {
    locale: undefined,
    subject: 'Xác thực email của bạn tại HiveShelf',
    greeting: 'Xin chào Reader,',
    duration: '12 giờ',
  },
] as const;

beforeEach(() => {
  smtp.sendMail.mockReset().mockResolvedValue({ messageId: 'test-message' });
  smtp.close.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Verification email templates', () => {
  it.each(cases)(
    'renders all parts for locale $locale',
    ({ locale, subject, greeting, duration }) => {
      const rendered = new TemplateRenderer().render(
        'verify-email',
        data,
        locale,
      );

      expect(rendered.subject).toBe(subject);
      expect(rendered.subject).not.toContain('test-token');
      expect(rendered.html).toContain(`lang="${locale ?? 'vi'}"`);
      for (const content of [rendered.html, rendered.text]) {
        expect(content).toContain(greeting);
        expect(content).toContain(duration);
        expect(content).toContain('test-token');
      }
      expect(rendered.html).toContain(
        `href="${data.verificationUrl.replaceAll('=', '&#x3D;')}"`,
      );
      expect(rendered.text).toContain(data.verificationUrl);
    },
  );

  it('falls back to Vietnamese for an unsupported runtime locale', () => {
    const renderer = new TemplateRenderer();
    expect(renderer.render('verify-email', data, 'fr' as Language)).toEqual(
      renderer.render('verify-email', data, Language.VI),
    );
  });

  it('keeps locales and recipient data separate when reusing the renderer cache', () => {
    const renderer = new TemplateRenderer();
    for (const locale of [Language.EN, Language.VI, Language.EN, Language.VI]) {
      const name = `Reader-${locale}`;
      const rendered = renderer.render(
        'verify-email',
        { ...data, name },
        locale,
      );
      expect(rendered.subject).toBe(
        locale === 'en' ? cases[1].subject : cases[0].subject,
      );
      expect(rendered.html).toContain(name);
      expect(rendered.text).toContain(name);
      expect(rendered.html).not.toContain(
        `Reader-${locale === 'en' ? 'vi' : 'en'}`,
      );
    }
  });

  it.each([Language.VI, Language.EN])(
    'escapes recipient HTML while preserving plain text in %s',
    (locale) => {
      const name = '<img src=x onerror="alert(1)"> & Reader';
      const rendered = new TemplateRenderer().render(
        'verify-email',
        { ...data, name },
        locale,
      );

      expect(rendered.html).not.toContain('<img');
      expect(rendered.html).toContain('&lt;img');
      expect(rendered.html).toContain('&amp; Reader');
      expect(rendered.text).toContain(name);
      expect(rendered.subject).not.toContain(name);
    },
  );

  it('retains strict rendering when template data is missing at runtime', () => {
    const incomplete = { ...data };
    Reflect.deleteProperty(incomplete, 'verificationUrl');
    expect(() =>
      new TemplateRenderer().render('verify-email', incomplete),
    ).toThrow('verificationUrl');
  });
});

describe('Verification email adapters', () => {
  it.each(cases)(
    'renders memory email for locale $locale',
    async ({ locale, subject, greeting }) => {
      const email = new InMemoryEmailService(new TemplateRenderer());
      await email.send({
        template: 'verify-email',
        to: 'reader@example.com',
        locale,
        data,
      });

      expect(email.outbox).toHaveLength(1);
      expect(email.outbox[0]).toMatchObject({
        to: 'reader@example.com',
        subject,
      });
      expect(email.outbox[0]?.html).toContain(greeting);
      expect(email.outbox[0]?.text).toContain(data.verificationUrl);
      email.clear();
      expect(email.outbox).toHaveLength(0);
    },
  );

  it.each(cases)(
    'sends SMTP subject, HTML and text for locale $locale',
    async ({ locale, subject, greeting }) => {
      const email = new SmtpEmailService(
        { host: 'localhost', port: 1025, from: 'sender@example.com' },
        new TemplateRenderer(),
      );
      try {
        await email.send({
          template: 'verify-email',
          to: 'reader@example.com',
          locale,
          data,
        });
        expect(smtp.sendMail).toHaveBeenCalledExactlyOnceWith({
          from: 'sender@example.com',
          to: 'reader@example.com',
          subject,
          html: expect.stringContaining(greeting),
          text: expect.stringContaining(data.verificationUrl),
        });
      } finally {
        email.onModuleDestroy();
      }
      expect(smtp.close).toHaveBeenCalledTimes(1);
    },
  );

  it.each(cases)(
    'sends Brevo subject, HTML and plain text for locale $locale',
    async ({ locale, subject, greeting }) => {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response('{}', { status: 201 }));
      vi.stubGlobal('fetch', fetchMock);
      const email = new BrevoEmailService(
        {
          apiKey: 'test-key',
          senderEmail: 'sender@example.com',
          senderName: 'HiveShelf',
        },
        new TemplateRenderer(),
      );

      await email.send({
        template: 'verify-email',
        to: 'reader@example.com',
        locale,
        data,
      });

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const body: unknown = JSON.parse(
        String(fetchMock.mock.calls[0]?.[1]?.body),
      );
      expect(body).toMatchObject({
        to: [{ email: 'reader@example.com' }],
        subject,
        htmlContent: expect.stringContaining(greeting),
        textContent: expect.stringContaining(data.verificationUrl),
      });
    },
  );

  it('propagates SMTP failure without automatically retrying', async () => {
    const failure = new Error('SMTP unavailable');
    smtp.sendMail.mockRejectedValue(failure);
    const email = new SmtpEmailService(
      { host: 'localhost', port: 1025, from: 'sender@example.com' },
      new TemplateRenderer(),
    );
    try {
      await expect(
        email.send({
          template: 'verify-email',
          to: 'reader@example.com',
          data,
        }),
      ).rejects.toBe(failure);
      expect(smtp.sendMail).toHaveBeenCalledTimes(1);
    } finally {
      email.onModuleDestroy();
    }
  });
});
