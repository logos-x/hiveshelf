import type { BookDetail } from "@hiveshelf/shared";
import type { ComponentPropsWithRef } from "react";
import { NextIntlClientProvider } from "next-intl";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import readerMessages from "../../../messages/en/reader.json";
import { TableOfContents } from "./table-of-contents";

const navigation = vi.hoisted(() => ({
  navidate: vi.fn(),
  isPending: false,
}));

vi.mock("./reader-navigation-provider", () => ({
  useReaderNavigation: () => navigation,
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({
    href,
    children,
    ref,
    className,
    onClick,
    "aria-current": ariaCurrent,
  }: ComponentPropsWithRef<"a">) => (
    <a ref={ref} href={href} className={className} onClick={onClick} aria-current={ariaCurrent}>
      {children}
    </a>
  ),
}));

const chapters: BookDetail["chapters"] = [1, 3, 5].map((order) => ({
  chapterId: `00000000-0000-4000-8000-${String(order).padStart(12, "0")}`,
  slug: `chapter-${order}`,
  order,
  title: `Title ${order}`,
}));

function renderContents(
  options: {
    chapters?: BookDetail["chapters"];
    currentOrder?: number;
    onNavigate?: () => void;
  } = {},
) {
  return render(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ reader: readerMessages }}>
      <TableOfContents
        slug="sample-book"
        chapters={options.chapters ?? chapters}
        currentOrder={options.currentOrder ?? 3}
        languageTag="en"
        onNavigate={options.onNavigate}
      />
    </NextIntlClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.clearAllMocks();
});

describe("TableOfContents", () => {
  it("renders all chapter links in order", () => {
    renderContents();

    const links = screen.getAllByRole("link");

    expect(links).toHaveLength(3);

    chapters.forEach((chapter, index) => {
      expect(links[index]).toHaveAttribute("href", `/books/sample-book/chapters/${chapter.order}`);

      expect(links[index]).toHaveAccessibleName(`Chapter ${chapter.order}: ${chapter.title}`);
    });
  });

  it("marks only the current chapter and updates after navigation", () => {
    const view = renderContents({ currentOrder: 3 });

    expect(screen.getByRole("link", { current: "page" })).toHaveAttribute(
      "href",
      "/books/sample-book/chapters/3",
    );

    view.unmount();

    renderContents({ currentOrder: 5 });

    expect(screen.getByRole("link", { current: "page" })).toHaveAttribute(
      "href",
      "/books/sample-book/chapters/5",
    );
  });

  it("shows the empty state when no chapters exist", () => {
    renderContents({ chapters: [] });

    expect(screen.getByText(readerMessages.navigation.noChapters)).toBeInTheDocument();

    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });

  it("calls onNavigate when a chapter is selected", () => {
    const onNavigate = vi.fn();

    renderContents({ onNavigate });

    const link = screen.getByRole("link", {
      name: "Chapter 5: Title 5",
    });

    // Ngăn jsdom thực hiện điều hướng thật.
    link.addEventListener("click", (event) => event.preventDefault());

    fireEvent.click(link);

    expect(onNavigate).toHaveBeenCalledOnce();
  });

  it("supports a long chapter list and marks the current chapter", () => {
    const longChapters: BookDetail["chapters"] = Array.from({ length: 500 }, (_, index) => {
      const order = index + 1;

      return {
        chapterId: `00000000-0000-4000-8000-${String(order).padStart(12, "0")}`,
        slug: `chapter-${order}`,
        order,
        title: `Title ${order}`,
      };
    });

    renderContents({
      chapters: longChapters,
      currentOrder: 250,
    });

    expect(screen.getAllByRole("link")).toHaveLength(500);

    expect(screen.getByRole("link", { current: "page" })).toHaveAttribute(
      "href",
      "/books/sample-book/chapters/250",
    );

    expect(screen.getByRole("link", { name: "Chapter 500: Title 500" })).toHaveAttribute(
      "href",
      "/books/sample-book/chapters/500",
    );
  });

  it("scrolls the chapter list when the current chapter is below view", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this.tagName === "OL") {
        return new DOMRect(0, 100, 240, 200);
      }

      return new DOMRect(0, 600, 240, 40);
    });

    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(200);

    renderContents({ currentOrder: 3 });

    expect(screen.getByRole("list").scrollTop).toBeGreaterThan(0);
  });
});
