"use client";

import { BookDetail } from "@hiveshelf/shared";
import { useEffect } from "react";
import { shouldHandleChapterArrow } from "@/lib/reader-keyboard";
import { getChapterNavigation } from "@/lib/chapter-navigation";
import { useReaderNavigation } from "@/components/reader/reader-navigation-provider";

type UseReaderKeyboardOptions = {
  slug: string;
  chapters: BookDetail["chapters"];
  currentOrder: number;
};

export function useReaderKeyboard({ slug, chapters, currentOrder }: UseReaderKeyboardOptions) {
  const { navigate, isPending } = useReaderNavigation();

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (isPending || !shouldHandleChapterArrow(event)) return;

      if (document.querySelector("dialog[open]")) return;

      const { previous, next } = getChapterNavigation(chapters, currentOrder);

      const target = event.key === "ArrowLeft" ? previous : next;

      if (!target) return;

      event.preventDefault();

      navigate(`/books/${encodeURIComponent(slug)}/chapters/${target.order}`);
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [slug, chapters, currentOrder, isPending, navigate]);

  return { isPending };
}
