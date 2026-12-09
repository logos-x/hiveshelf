import { BookDetail } from "@hiveshelf/shared";

type ChapterSummary = BookDetail["chapters"][number];

export function getChapterNavigation(chapters: readonly ChapterSummary[], currentOrder: number) {
  const currentIndex = chapters.findIndex((chapter) => chapter.order === currentOrder);

  if (currentIndex === -1) {
    return {
      current: null,
      previous: null,
      next: null,
    };
  }

  return {
    current: chapters[currentIndex],
    previous: chapters[currentIndex - 1] ?? null,
    next: chapters[currentIndex + 1] ?? null,
  };
}
