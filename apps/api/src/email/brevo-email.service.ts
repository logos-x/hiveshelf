import { EmailService, SendEmailInput, TemplateName } from './email.service.ts';
import { TemplateRenderer } from './template-renderer.ts';

export interface BrevoEmailConfig {
  apiKey: string;
  senderEmail: string;
  senderName: string;
}

export class BrevoEmailService implements EmailService {
  constructor(
    private readonly config: BrevoEmailConfig,
    private readonly renderer: TemplateRenderer,
  ) {}

  async send<T extends TemplateName>(input: SendEmailInput<T>): Promise<void> {
    const rendered = this.renderer.render(
      input.template,
      input.data,
      input.locale,
    );

    const recipients = Array.isArray(input.to) ? input.to : [input.to];

    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': this.config.apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sender: {
          name: this.config.senderName,
          email: this.config.senderEmail,
        },
        to: recipients.map((email) => ({ email })),
        subject: rendered.subject,
        htmlContent: rendered.html,
        textContent: rendered.text,
      }),
      signal: AbortSignal.timeout(15000),
    });

    await response.text();

    if (!response.ok) {
      throw new Error(
        `Brevo email request failed with HTTP ${response.status}`,
      );
    }
  }
}
