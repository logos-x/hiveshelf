import { afterEach, describe, expect, it, vi } from 'vitest';
import { BrevoEmailService } from './brevo-email.service.ts';
import { TemplateRenderer } from './template-renderer.ts';

function createService() {
  return new BrevoEmailService(
    {
      apiKey: 'test-key',
      senderEmail: 'sender@example.com',
      senderName: 'HiveShelf',
    },
    new TemplateRenderer(),
  );
}

const input = {
  template: 'welcome' as const,
  to: ['reader@example.com', 'another@example.com'],
  data: {
    name: 'Reader',
    appUrl: 'https://example.com',
  },
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('BrevoEmailService', () => {
  it('sends the rendered template to the requested recipients', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ messageId: 'test-message-id' }), {
        status: 201,
      }),
    );

    vi.stubGlobal('fetch', fetchMock);

    await createService().send(input);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.brevo.com/v3/smtp/email',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'api-key': 'test-key',
        }),
      }),
    );

    const options = fetchMock.mock.calls[0]?.[1];
    const body = JSON.parse(String(options?.body));

    expect(body).toMatchObject({
      sender: {
        name: 'HiveShelf',
        email: 'sender@example.com',
      },
      to: [{ email: 'reader@example.com' }, { email: 'another@example.com' }],
      subject: 'Welcome Reader to HiveShelf',
    });

    expect(body.htmlContent).toContain('Hi Reader!');
    expect(body.htmlContent).toContain('https://example.com');
  });

  it.each([401, 503])(
    'reports HTTP %s without leaking the response body or retrying',
    async (status) => {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          new Response('private-provider-response', { status }),
        );

      vi.stubGlobal('fetch', fetchMock);

      await expect(createService().send(input)).rejects.toThrow(
        new Error(`Brevo email request failed with HTTP ${status}`),
      );

      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );

  it('propagates timeout without automatically sending again', async () => {
    const timeout = new DOMException('Request timed out', 'TimeoutError');
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(timeout);

    vi.stubGlobal('fetch', fetchMock);

    await expect(createService().send(input)).rejects.toBe(timeout);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
