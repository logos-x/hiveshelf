import { createServer } from 'node:http';
import { pinoHttp } from 'pino-http';
import request from 'supertest';
import { expect, it } from 'vitest';
import { buildLoggerParams } from './logger.config.js';

it('sanitizes HTTP logs while preserving the request URL', async () => {
  const options = buildLoggerParams({
    isProd: true,
    level: 'info',
  }).pinoHttp;

  if (!options || Array.isArray(options) || 'write' in options) {
    throw new Error('Expected pinoHttp options object');
  }

  let output = '';

  const logger = pinoHttp(options, {
    write(chunk: string) {
      output += chunk;
    },
  });

  const server = createServer((req, res) => {
    logger(req, res);

    res.setHeader('Content-Type', 'application/json');

    // Chỉ là fixture test để chứng minh URL gốc không bị sửa.
    res.end(JSON.stringify({ receivedUrl: req.url }));
  });

  const url = '/reset?token=fake-http-secret&%74oken=fake-encoded-secret';

  const response = await request(server)
    .get(url)
    .set('Referer', 'https://web.example.test/reset?token=fake-referer-secret')
    .expect(200);

  expect(response.body.receivedUrl).toBe(url);

  const entries = output
    .trim()
    .split('\n')
    .filter(Boolean)
    .map(
      (line) =>
        JSON.parse(line) as {
          req?: {
            url?: string;
            headers?: Record<string, unknown>;
          };
        },
    );

  const completed = entries.find((entry) => entry.req);

  expect(completed).toBeDefined();
  expect(completed?.req?.url).toBe('/reset');
  expect(completed?.req?.headers?.referer).toBe(
    'https://web.example.test/reset',
  );

  expect(output).not.toContain('fake-http-secret');
  expect(output).not.toContain('fake-encoded-secret');
  expect(output).not.toContain('fake-referer-secret');
});
