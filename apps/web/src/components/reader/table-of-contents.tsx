"use client";

import { BookDetail } from "@hiveshelf/shared";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { ReaderChapterLink } from "@/components/reader/reader-chapter-link";

type TableOfContentsProps = {
  slug: string;
  chapters: BookDetail["chapters"];
  currentOrder: number;
  languageTag: string;
  onNavigate?: () => void;
};

export function TableOfContents({
  slug,
  chapters,
  currentOrder,
  languageTag,
  onNavigate,
}: TableOfContentsProps) {
  const t = useTranslations("reader.navigation");
  const listRef = useRef<HTMLOListElement>(null);
  const currentLinkRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    const list = listRef.current;
    const link = currentLinkRef.current;

    if (!list || !link) return;

    const listRect = list.getBoundingClientRect();
    const linkRect = link.getBoundingClientRect();

    list.scrollTop += linkRect.top - listRect.top - list.clientHeight / 2 + linkRect.height / 2;
  }, [currentOrder, chapters]);

  return (
    <nav aria-label={t("tableOfContents")} className="flex h-full min-h-0 flex-col">
      <h2 className="shrink-0 px-3 py-4 text-base font-semibold">{t("tableOfContents")}</h2>

      {chapters.length === 0 ? (
        <p className="px-3 py-4 text-sm text-muted-foreground">{t("noChapters")}</p>
      ) : (
        <ol
          ref={listRef}
          className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain px-2 pb-4"
        >
          {chapters.map((chapter) => {
            const isCurrent = chapter.order === currentOrder;

            return (
              <li key={chapter.chapterId}>
                <ReaderChapterLink
                  ref={isCurrent ? currentLinkRef : undefined}
                  href={`/books/${encodeURIComponent(slug)}/chapters/${chapter.order}`}
                  prefetch={false}
                  scroll={true}
                  aria-current={isCurrent ? "page" : undefined}
                  onClick={() => onNavigate?.()}
                  className={[
                    "block rounded-lg px-3 py-3 text-sm",
                    "[overflow-wrap:anywhere] transition-colors",
                    "focus-visible:outline-2 focus-visible:outline-offset-2",
                    isCurrent
                      ? "bg-muted font-semibold text-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  ].join(" ")}
                >
                  <span lang={languageTag}>
                    {t("chapterLink", {
                      order: chapter.order,
                      title: chapter.title,
                    })}
                  </span>
                </ReaderChapterLink>
              </li>
            );
          })}
        </ol>
      )}
    </nav>
  );
}
