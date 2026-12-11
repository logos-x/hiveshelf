import { z } from 'zod';
import { S3StorageService } from '../src/storage/s3-storage.service.ts';
import { randomUUID } from 'node:crypto';
import {
  sampleCover,
  sampleCoverMimeType,
} from '../prisma/fixtures/sample-cover.ts';

async function main() {
  const schema = z.object({
    DEPLOY_S3_ENDPOINT: z.url(),
    DEPLOY_S3_REGION: z.string().min(1),
    DEPLOY_S3_ACCESS_KEY: z.string().min(1),
    DEPLOY_S3_SECRET_KEY: z.string().min(1),
  });

  const result = schema.safeParse(process.env);

  if (!result.success) {
    const fields = result.error.issues
      .map((issue) => issue.path.join('.'))
      .join(', ');

    throw new Error(`Missing or invalid configuration: ${fields}`);
  }

  const env = result.data;
  const storage = new S3StorageService({
    endpoint: env.DEPLOY_S3_ENDPOINT,
    region: env.DEPLOY_S3_REGION,
    bucket: 'hiveshelf-production',
    accessKeyId: env.DEPLOY_S3_ACCESS_KEY,
    secretAccessKey: env.DEPLOY_S3_SECRET_KEY,
    forcePathStyle: true,
  });

  const key = `checks/${randomUUID()}.png`;
  let uploaded = false;

  try {
    await storage.put(key, sampleCover, sampleCoverMimeType);
    uploaded = true;
    console.log('Upload: OK');

    if (!(await storage.exists(key))) {
      throw new Error(`Uploaded object was not found`);
    }

    const url = await storage.getSignedUrl(key, 60);
    const response = await fetch(url, {
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      throw new Error(`Signed URL returned HTTP ${response.status}`);
    }

    const downloaded = Buffer.from(await response.arrayBuffer());

    if (!downloaded.equals(sampleCover)) {
      throw new Error('Downloaded content differs from uploaded content');
    }

    console.log('Signed URL and content: OK');
  } finally {
    try {
      if (uploaded) {
        await storage.delete(key);
        console.log('Test file deleted.');
      }
    } finally {
      storage.onModuleDestroy();
    }
  }
}

main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : 'Storage check failed',
  );
  process.exitCode = 1;
});
