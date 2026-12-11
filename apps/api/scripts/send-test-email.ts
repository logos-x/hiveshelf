import { z } from 'zod';
import { BrevoEmailService } from '../src/email/brevo-email.service.ts';
import { TemplateRenderer } from '../src/email/template-renderer.ts';

const schema = z.object({
  BREVO_API_KEY: z.string().min(1),
  BREVO_SENDER_EMAIL: z.email(),
  BREVO_TEST_TO: z.email(),
});

async function main() {
  const result = schema.safeParse(process.env);

  if (!result.success) {
    const fields = result.error.issues
      .map((issue) => issue.path.join('.'))
      .join(', ');

    throw new Error(`Missing or invalid configuration: ${fields}`);
  }

  const env = result.data;

  const email = new BrevoEmailService(
    {
      apiKey: env.BREVO_API_KEY,
      senderEmail: env.BREVO_SENDER_EMAIL,
      senderName: 'HiveShelf',
    },
    new TemplateRenderer(),
  );

  await email.send({
    template: 'welcome',
    to: env.BREVO_TEST_TO,
    data: {
      name: 'Reader',
      appUrl: 'http://localhost:3000',
    },
  });

  console.log('Brevo accepted the email. Check the recipient inbox.');
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Email test failed');
  process.exitCode = 1;
});
