import { DefaultTreeAdapterMap, parseFragment, serialize } from "parse5";

type HtmlNode = DefaultTreeAdapterMap["node"];

/**
 * Only accept HTML sanitized from API
 * This function to add paragraph index, not replace sanitizer
 */
export function addParagraphIndices(sanitizedHtml: string): string {
  const fragment = parseFragment(sanitizedHtml);
  let paragraphIndex = 0;

  function visit(node: HtmlNode): void {
    if ("tagName" in node && node.tagName === "p") {
      paragraphIndex += 1;

      node.attrs = node.attrs.filter((attribute) => attribute.name !== "data-p");

      node.attrs.push({
        name: "data-p",
        value: String(paragraphIndex),
      });
    }

    if ("childNodes" in node) {
      for (const child of node.childNodes) {
        visit(child);
      }
    }
  }

  visit(fragment);

  return serialize(fragment);
}

export function getChapterDescription(sanitizedHtml: string): string {
  const fragment = parseFragment(sanitizedHtml);
  const parts: string[] = [];

  const blockTags = new Set(["p", "h2", "h3", "h4", "blockquote", "ul", "ol", "li", "br", "hr"]);

  function visit(node: HtmlNode): void {
    if (node.nodeName === "#text" && "value" in node) {
      parts.push(node.value);
      return;
    }

    const isBlock = "tagName" in node && blockTags.has(node.tagName);

    if (isBlock) parts.push(" ");

    if ("childNodes" in node) {
      for (const child of node.childNodes) visit(child);
    }

    if (isBlock) parts.push(" ");
  }

  visit(fragment);

  const text = parts.join("").replace(/\s+/g, " ").trim();
  const characters = Array.from(text);

  if (characters.length <= 160) return text;

  const suffix = "...";
  const excerpt = characters.slice(0, 160 - suffix.length).join("");
  const lastSpace = excerpt.lastIndexOf(" ");

  const shortened = lastSpace > 0 ? excerpt.slice(0, lastSpace) : excerpt;

  return `${shortened.trimEnd()}${suffix}`;
}
