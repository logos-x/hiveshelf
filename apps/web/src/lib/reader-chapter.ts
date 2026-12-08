import "server-only";
import { cache } from "react";
import { getChapter } from "@/lib/books";
import { getPreparedChapterContent } from "@/lib/reader-cache";

export const getReaderChapter = cache(async (slug: string, order: number) => {
  const chapter = await getChapter(slug, order);

  if (!chapter) return null;

  const prepared = await getPreparedChapterContent(
    chapter.chapterVersionId,
    chapter.contentFormatVersion,
    chapter.html,
  );

  return {
    ...chapter,
    html: prepared.html,
    description: prepared.description,
  };
});
