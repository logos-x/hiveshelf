import type { ReactNode } from "react";
import { getBook } from "@/lib/books";
import { notFound } from "next/navigation";
import { ReaderShell } from "@/components/reader/reader-shell";
import { ReaderNavigationProvider } from "@/components/reader/reader-navigation-provider";

type ChaptersLayoutProps = {
  children: ReactNode;
  params: Promise<{
    locale: string;
    slug: string;
  }>;
};

export default async function ChaptersLayout({ children, params }: ChaptersLayoutProps) {
  const { slug } = await params;
  const book = await getBook(slug);

  if (!book) notFound();

  return (
    <ReaderNavigationProvider>
      <ReaderShell
        book={{
          slug: book.slug,
          chapters: book.chapters,
          languageTag: book.languageTag,
        }}
      >
        {children}
      </ReaderShell>
    </ReaderNavigationProvider>
  );
}
