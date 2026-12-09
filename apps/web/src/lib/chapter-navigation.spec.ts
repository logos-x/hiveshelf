import { describe, expect, it } from "vitest";
import type { BookDetail } from "@hiveshelf/shared";
import { getChapterNavigation } from "./chapter-navigation";

const chapters: BookDetail["chapters"] = [
  {
    chapterId: "00000000-0000-4000-8000-000000000001",
    slug: "chapter-1",
    order: 1,
    title: "Chương 1",
  },
  {
    chapterId: "00000000-0000-4000-8000-000000000003",
    slug: "chapter-3",
    order: 3,
    title: "Chương 3",
  },
  {
    chapterId: "00000000-0000-4000-8000-000000000005",
    slug: "chapter-5",
    order: 5,
    title: "Chương 5",
  },
];

describe("getChapterNavigation", () => {
  it("finds adjacent chapters when order numbers have gaps", () => {
    expect(getChapterNavigation(chapters, 3)).toEqual({
      current: chapters[1],
      previous: chapters[0],
      next: chapters[2],
    });
  });

  it("has no previous chapter at the beginning", () => {
    expect(getChapterNavigation(chapters, 1)).toEqual({
      current: chapters[0],
      previous: null,
      next: chapters[1],
    });
  });

  it("has no next chapter at the end", () => {
    expect(getChapterNavigation(chapters, 5)).toEqual({
      current: chapters[2],
      previous: chapters[1],
      next: null,
    });
  });

  it("has no adjacent chapters for a single chapter", () => {
    expect(getChapterNavigation([chapters[0]!], 1)).toEqual({
      current: chapters[0],
      previous: null,
      next: null,
    });
  });

  it("handles an empty chapter list", () => {
    expect(getChapterNavigation([], 1)).toEqual({
      current: null,
      previous: null,
      next: null,
    });
  });

  it("does not navigate when the current chapter is missing", () => {
    expect(getChapterNavigation(chapters, 2)).toEqual({
      current: null,
      previous: null,
      next: null,
    });
  });
});
