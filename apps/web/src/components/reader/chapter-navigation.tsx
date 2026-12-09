"use client";

import { BookDetail } from "@hiveshelf/shared";
import { useTranslations } from "next-intl";
import { getChapterNavigation } from "@/lib/chapter-navigation";
import { ArrowLeftIcon, ArrowRightIcon } from "@phosphor-icons/react";
import { ReaderChapterLink } from "@/components/reader/reader-chapter-link";

type ChapterNavigationProps = {
  slug: string;
  chapters: BookDetail["chapters"];
  currentOrder: number;
  position: "top" | "bottom";
};

export function ChapterNavigation({
  slug,
  chapters,
  currentOrder,
  position,
}: ChapterNavigationProps) {
  const t = useTranslations("reader.navigation");
  const { previous, next } = getChapterNavigation(chapters, currentOrder);

  if (!previous && !next) return null;

  const linkClassName =
    "inline-flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 " +
    "text-sm font-medium text-muted-foreground transition-colors " +
    "hover:bg-muted hover:text-foreground " +
    "focus-visible:outline-2 focus-visible:outline-offset-4";

  return (
    <nav
      aria-label={t(position === "top" ? "topNavigation" : "bottomNavigation")}
      className={
        position === "top"
          ? "mt-5 mb-8 flex items-center justify-between gap-3"
          : "mt-10 flex items-center justify-between gap-3 border-t pt-5"
      }
    >
      {previous && (
        <ReaderChapterLink
          href={`/books/${encodeURIComponent(slug)}/chapters/${previous.order}`}
          prefetch={false}
          scroll={true}
          className={linkClassName}
        >
          <ArrowLeftIcon size={18} className="shrink-0" aria-hidden="true" />
          <span>{t("previousChapter")}</span>
        </ReaderChapterLink>
      )}

      {next && (
        <ReaderChapterLink
          href={`/books/${encodeURIComponent(slug)}/chapters/${next.order}`}
          prefetch={true}
          scroll={true}
          className={`${linkClassName} ml-auto`}
        >
          <span>{t("nextChapter")}</span>
          <ArrowRightIcon size={18} className="shrink-0" aria-hidden="true" />
        </ReaderChapterLink>
      )}
    </nav>
  );
}
