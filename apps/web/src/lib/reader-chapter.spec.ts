import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChapterContent } from "@hiveshelf/shared";

vi.mock("server-only", () => ({}));

vi.mock("./books", () => ({
  getChapter: vi.fn(),
}));

vi.mock("./reader-cache", () => ({
  getPreparedChapterContent: vi.fn(),
}));

import { getChapter } from "./books";
import { getPreparedChapterContent } from "./reader-cache";
import { getReaderChapter } from "./reader-chapter";

const getChapterMock = vi.mocked(getChapter);
const prepareMock = vi.mocked(getPreparedChapterContent);

const chapter = {
  workId: "11111111-1111-4111-8111-111111111111",
  editionId: "22222222-2222-4222-8222-222222222222",
  chapterId: "33333333-3333-4333-8333-333333333333",
  chapterVersionId: "44444444-4444-4444-8444-444444444444",
  order: 1,
  title: "Chương một",
  html: '<p id="p-1">Nội dung chương.</p>',
  contentFormatVersion: 2,
} satisfies ChapterContent;

beforeEach(() => {
  vi.resetAllMocks();
});

describe("getReaderChapter", () => {
  it("prepares the published version returned by the API", async () => {
    const preparedHtml = '<p id="p-1" data-p="1">Nội dung chương.</p>';

    getChapterMock.mockResolvedValueOnce(chapter);

    prepareMock.mockResolvedValueOnce({
      chapterVersionId: chapter.chapterVersionId,
      contentFormatVersion: chapter.contentFormatVersion,
      html: preparedHtml,
      description: "Nội dung chương.",
    });

    const result = await getReaderChapter("ten-sach", 1);

    expect(getChapterMock).toHaveBeenCalledWith("ten-sach", 1);

    expect(prepareMock).toHaveBeenCalledExactlyOnceWith(
      chapter.chapterVersionId,
      chapter.contentFormatVersion,
      chapter.html,
    );

    expect(result).toEqual({
      ...chapter,
      html: preparedHtml,
      description: "Nội dung chương.",
    });
  });

  it("returns null without accessing cached content when unavailable", async () => {
    getChapterMock.mockResolvedValueOnce(null);

    const result = await getReaderChapter("ten-sach", 1);

    expect(result).toBeNull();
    expect(prepareMock).not.toHaveBeenCalled();
  });

  it("propagates API errors without accessing cached content", async () => {
    const error = new Error("API unavailable");
    getChapterMock.mockRejectedValueOnce(error);

    await expect(getReaderChapter("ten-sach", 1)).rejects.toBe(error);

    expect(prepareMock).not.toHaveBeenCalled();
  });

  it("propagates content preparation errors", async () => {
    const error = new Error("Content preparation failed");

    getChapterMock.mockResolvedValueOnce(chapter);
    prepareMock.mockRejectedValueOnce(error);

    await expect(getReaderChapter("ten-sach", 1)).rejects.toBe(error);
  });

  it("uses the new version when the API returns updated content", async () => {
    const updatedChapter = {
      ...chapter,
      chapterVersionId: "55555555-5555-4555-8555-555555555555",
      html: '<p id="p-1">Nội dung đã cập nhật.</p>',
    };

    getChapterMock.mockResolvedValueOnce(updatedChapter);

    prepareMock.mockResolvedValueOnce({
      chapterVersionId: updatedChapter.chapterVersionId,
      contentFormatVersion: updatedChapter.contentFormatVersion,
      html: '<p id="p-1" data-p="1">Nội dung đã cập nhật.</p>',
      description: "Nội dung đã cập nhật.",
    });

    const result = await getReaderChapter("ten-sach", 1);

    expect(prepareMock).toHaveBeenCalledExactlyOnceWith(
      updatedChapter.chapterVersionId,
      updatedChapter.contentFormatVersion,
      updatedChapter.html,
    );

    expect(result?.chapterVersionId).toBe(updatedChapter.chapterVersionId);
    expect(result?.description).toBe("Nội dung đã cập nhật.");
  });
});
