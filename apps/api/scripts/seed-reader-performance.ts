import './load-env.ts';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.ts';
import { createChapterVersion } from '../src/common/content/chapter-version.writer.ts';
import { longChapterFixture } from '../prisma/fixtures/long-chapter.ts';

const workSlug = 'reader-performance-fixture';

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error('DATABASE_URL is required.');
  }

  const databaseUrl = new URL(connectionString);

  if (
    process.env.NODE_ENV === 'production' ||
    !['localhost', '127.0.0.1', '[::1]'].includes(databaseUrl.hostname)
  ) {
    throw new Error('This fixture script only supports a local database.');
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({
      connectionString,
      connectionTimeoutMillis: 3000,
    }),
  });

  try {
    await prisma.$transaction(
      async (tx) => {
        const existing = await tx.work.findUnique({
          where: { slug: workSlug },
        });

        if (existing) {
          throw new Error(
            'Performance fixture already exists. No data was changed.',
          );
        }

        const work = await tx.work.create({
          data: {
            slug: workSlug,
            originalTitle: 'Sách thử hiệu năng trình đọc',
            authorNames: ['HiveShelf Development Team'],
          },
        });

        const edition = await tx.edition.create({
          data: {
            workId: work.id,
            slug: `${workSlug}-vi`,
            languageTag: 'vi',
            title: 'Sách thử hiệu năng trình đọc',
            description: 'Dữ liệu mẫu để đo hiệu năng chương dài.',
          },
        });

        const source = await tx.editionSource.create({
          data: {
            editionId: edition.id,
            sourceType: 'ADMIN_ENTRY',
            citation: 'Original HiveShelf reader performance fixture.',
            rightsBasis: 'PERMISSION',
            rightsStatement: 'Nội dung mẫu do nhóm phát triển tạo để kiểm thử.',
          },
        });

        const chapter = await tx.chapter.create({
          data: {
            editionId: edition.id,
            slug: 'long-chapter',
            position: 1,
          },
        });

        const version = await createChapterVersion(tx, {
          chapterId: chapter.id,
          editionId: edition.id,
          versionNumber: 1,
          title: longChapterFixture.title,
          html: longChapterFixture.html,
          editionSourceId: source.id,
        });

        await tx.chapter.update({
          where: { id: chapter.id },
          data: { publishedVersionId: version.id },
        });

        await tx.edition.update({
          where: { id: edition.id },
          data: {
            status: 'PUBLISHED',
            publishedAt: new Date(),
          },
        });
      },
      { timeout: 30000 },
    );

    console.log({
      slug: workSlug,
      paragraphs: longChapterFixture.paragraphCount,
      words: longChapterFixture.wordCount,
      path: `/vi/books/${workSlug}/chapters/1`,
    });
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : 'Fixture creation failed.',
  );
  process.exitCode = 1;
});
