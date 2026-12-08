import { describe, expect, it } from "vitest";
import { addParagraphIndices, getChapterDescription } from "./reader-html";

describe("addParagraphIndices", () => {
  it("numbers paragraphs, including paragraphs inside blockquotes", () => {
    const result = addParagraphIndices(
      '<p id="p-1">Một</p>' + '<blockquote><p id="p-2">Hai</p></blockquote>' + '<p id="p-3">Ba</p>',
    );

    expect(result).toBe(
      '<p id="p-1" data-p="1">Một</p>' +
        '<blockquote><p id="p-2" data-p="2">Hai</p></blockquote>' +
        '<p id="p-3" data-p="3">Ba</p>',
    );
  });

  it("preserves safe formatting, links and escaped text", () => {
    const result = addParagraphIndices(
      '<p id="p-1"><strong>Tiếng Việt</strong> &amp; ' +
        '<a href="https://example.com" ' +
        'rel="noopener noreferrer nofollow">Nguồn</a> ' +
        "&lt;script&gt;</p>",
    );

    expect(result).toContain("<strong>Tiếng Việt</strong>");
    expect(result).toContain('href="https://example.com"');
    expect(result).toContain('rel="noopener noreferrer nofollow"');
    expect(result).toContain("&lt;script&gt;");
    expect(result).not.toContain("<script>");
  });

  it("produces the same result when applied again", () => {
    const first = addParagraphIndices('<p id="p-1">Một</p>');

    expect(addParagraphIndices(first)).toBe(first);
  });

  it("handles empty content", () => {
    expect(addParagraphIndices("")).toBe("");
  });
});

describe("getChapterDescription", () => {
  it("extracts text and decodes HTML entities", () => {
    expect(getChapterDescription("<p>Tiếng <strong>Việt</strong> &amp; sách.</p>")).toBe(
      "Tiếng Việt & sách.",
    );
  });

  it("separates paragraphs and normalizes whitespace", () => {
    expect(getChapterDescription("<p>Đoạn một.</p><p>Đoạn   hai.<br>Dòng mới.</p>")).toBe(
      "Đoạn một. Đoạn hai. Dòng mới.",
    );
  });

  it("preserves adjacent text around inline formatting", () => {
    expect(getChapterDescription("<p>Đọc <em>sá</em>ch.</p>")).toBe("Đọc sách.");
  });

  it("limits long descriptions and adds an ellipsis", () => {
    const description = getChapterDescription(`<p>${"Một chương sách dài. ".repeat(30)}</p>`);

    expect(Array.from(description).length).toBeLessThanOrEqual(160);
    expect(description.endsWith("...")).toBe(true);
  });

  it("handles empty content", () => {
    expect(getChapterDescription("")).toBe("");
  });

  it.each(["", "   ", "<p></p>", "<p> \n </p>", "<p>&nbsp;</p>", "<p><br></p>"])(
    "returns empty text for blank HTML: %j",
    (html) => {
      expect(getChapterDescription(html)).toBe("");
    },
  );

  it.each(["a", "😀"])("limits unbroken text to 160 characters: %s", (character) => {
    const description = getChapterDescription(`<p>${character.repeat(200)}</p>`);

    expect(Array.from(description)).toHaveLength(160);
    expect(description).toBe(`${character.repeat(157)}...`);
  });

  it("preserves text containing exactly 160 characters", () => {
    const text = "a".repeat(160);

    expect(getChapterDescription(`<p>${text}</p>`)).toBe(text);
  });
});
