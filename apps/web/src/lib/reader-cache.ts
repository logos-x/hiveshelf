import "server-only";
import { unstable_cache } from "next/cache";
import { addParagraphIndices, getChapterDescription } from "@/lib/reader-html";

export const getPreparedChapterContent = unstable_cache(
  async (chapterVersionId: string, contentFormatVersion: number, sanitizedHtml: string) => {
    return {
      chapterVersionId,
      contentFormatVersion,
      html: addParagraphIndices(sanitizedHtml),
      description: getChapterDescription(sanitizedHtml),
    };
  },
  ["reader-content-v2"],
  {
    revalidate: 3600,
  },
);
