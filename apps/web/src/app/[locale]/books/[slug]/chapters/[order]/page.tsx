import { ChapterParamsSchema } from "@hiveshelf/shared";
import { notFound } from "next/navigation";
import { getBook } from "@/lib/books";
import { getReaderChapter } from "@/lib/reader-chapter";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { ChapterContent } from "@/components/reader/chapter-content";
import { Metadata } from "next";
import { ChapterNavigation } from "@/components/reader/chapter-navigation";

type ChapterPageProps = {
  params: Promise<{
    locale: string;
    slug: string;
    order: string;
  }>;
};

export async function generateMetadata({ params }: ChapterPageProps): Promise<Metadata> {
  const { slug, order } = await params;

  const parsed = ChapterParamsSchema.safeParse({
    slug,
    order,
  });

  if (!parsed.success) notFound();

  const [book, chapter] = await Promise.all([
    getBook(parsed.data.slug),
    getReaderChapter(parsed.data.slug, parsed.data.order),
  ]);

  if (!book || !chapter) notFound();

  return {
    title: {
      absolute: `${chapter.title} - ${book.title}`,
    },
    description: chapter.description,
  };
}

export default async function ChapterPage({ params }: ChapterPageProps) {
  const { locale, slug, order } = await params;

  const parsed = ChapterParamsSchema.safeParse({
    slug,
    order,
  });

  if (!parsed.success) notFound();

  const [book, chapter, t, readerT] = await Promise.all([
    getBook(parsed.data.slug),
    getReaderChapter(parsed.data.slug, parsed.data.order),
    getTranslations({
      locale,
      namespace: "catalog.bookDetail",
    }),
    getTranslations({
      locale,
      namespace: "reader",
    }),
  ]);

  if (!book || !chapter) notFound();

  const hasContent = chapter.description.length > 0;

  return (
    <main className="mx-auto w-full max-w-3xl min-w-0 px-4 py-8 sm:px-6">
      <Link
        href={`/books/${encodeURIComponent(book.slug)}`}
        className="inline-block rounded underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4"
      >
        {t("backToBook")}
      </Link>

      <header className="mt-8 min-w-0">
        <p
          lang={book.languageTag}
          className="text-sm text-muted-foreground [overflow-wrap:anywhere]"
        >
          {book.title}
        </p>

        <h1
          id="chapter-title"
          lang={book.languageTag}
          className="mt-2 text-2xl font-bold [overflow-wrap:anywhere] sm:text-3xl"
        >
          {chapter.title}
        </h1>
      </header>

      <ChapterNavigation
        slug={book.slug}
        chapters={book.chapters}
        currentOrder={chapter.order}
        position="top"
      />

      <div lang={book.languageTag} className="mt-8 min-w-0">
        {hasContent ? (
          <ChapterContent chapter={chapter} labelledBy="chapter-title" />
        ) : (
          <article
            aria-labelledby="chapter-title"
            data-chapter-version-id={chapter.chapterVersionId}
          >
            <p lang={locale} className="text-muted-foreground">
              {readerT("emptyContent")}
            </p>
          </article>
        )}
      </div>

      <ChapterNavigation
        slug={book.slug}
        chapters={book.chapters}
        currentOrder={chapter.order}
        position="bottom"
      />
    </main>
  );
}
