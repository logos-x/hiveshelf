"use client";

import { BookDetail, ChapterParamsSchema } from "@hiveshelf/shared";
import { ReactNode } from "react";
import { useSelectedLayoutSegment } from "next/navigation";
import { TableOfContents } from "@/components/reader/table-of-contents";
import { MobileTableOfContents } from "@/components/reader/mobile-table-of-contents";
import { useReaderKeyboard } from "@/components/reader/use-reader-keyboard";

type ReaderShellProps = {
  book: Pick<BookDetail, "slug" | "chapters" | "languageTag">;
  children: ReactNode;
};

export function ReaderShell({ book, children }: ReaderShellProps) {
  const segment = useSelectedLayoutSegment();

  const parsed = ChapterParamsSchema.safeParse({
    slug: book.slug,
    order: segment,
  });

  const currentOrder = parsed.success ? parsed.data.order : 0;

  useReaderKeyboard({
    slug: book.slug,
    chapters: book.chapters,
    currentOrder,
  });

  return (
    <div className="mx-auto w-full max-w-7xl lg:grid lg:grid-cols-[18rem_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh min-h-0 border-y py-4 lg:block">
        <TableOfContents
          slug={book.slug}
          chapters={book.chapters}
          currentOrder={currentOrder}
          languageTag={book.languageTag}
        />
      </aside>

      <div className="min-w-0">
        <MobileTableOfContents book={book} currentOrder={currentOrder} />

        {children}
      </div>
    </div>
  );
}
