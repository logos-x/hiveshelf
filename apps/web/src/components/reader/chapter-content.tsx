import type { ChapterContent as ChapterContentResponse } from "@hiveshelf/shared";
import styles from "./chapter-content.module.css";

type ChapterContentProps = {
  chapter: Pick<ChapterContentResponse, "chapterVersionId" | "html">;
  labelledBy?: string;
};

export function ChapterContent({ chapter, labelledBy }: ChapterContentProps) {
  return (
    <article
      className={styles.content}
      aria-labelledby={labelledBy}
      data-chapter-version-id={chapter.chapterVersionId}
      dangerouslySetInnerHTML={{ __html: chapter.html }}
    />
  );
}
