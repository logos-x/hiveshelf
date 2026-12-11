import './scripts/load-env.js';
import { defineConfig } from 'prisma/config';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';

const apiDir = dirname(fileURLToPath(import.meta.url));
const databaseUrl = process.env.DATABASE_URL ?? '';
const caFile = process.env.DATABASE_SSL_CA_FILE;

let migrationUrl = databaseUrl;

if (caFile && databaseUrl) {
  const certificatePath = resolve(apiDir, caFile);

  if (!existsSync(certificatePath)) {
    throw new Error('Database CA certificate file was not found');
  }

  const url = new URL(databaseUrl);

  url.searchParams.set('sslmode', 'require');
  url.searchParams.set('sslcert', certificatePath);
  url.searchParams.set('sslaccept', 'strict');

  migrationUrl = url.toString();
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: migrationUrl,
  },
});
