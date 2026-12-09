import type { ComponentProps } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Link } from "@/i18n/navigation";
import { ReaderChapterLink } from "./reader-chapter-link";

const navigation = vi.hoisted(() => ({
  navigate: vi.fn(),
  isPending: false,
}));

vi.mock("./reader-navigation-provider", () => ({
  useReaderNavigation: () => navigation,
}));

vi.mock("@/i18n/navigation", () => ({
  Link: vi.fn(({ href, children }: ComponentProps<"a">) => <a href={href}>{children}</a>),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ReaderChapterLink", () => {
  it("preserves the destination and accessible link text", () => {
    render(
      <ReaderChapterLink href="/books/sample-book/chapters/3">Next chapter</ReaderChapterLink>,
    );

    expect(screen.getByRole("link", { name: "Next chapter" })).toHaveAttribute(
      "href",
      "/books/sample-book/chapters/3",
    );

    expect(navigation.navigate).not.toHaveBeenCalled();
  });

  it("delegates navigation to the shared provider", () => {
    render(
      <ReaderChapterLink href="/books/sample-book/chapters/3">Next chapter</ReaderChapterLink>,
    );

    const call = vi.mocked(Link).mock.calls[0];
    if (!call) throw new Error("Expected Link to be rendered");

    const props = call[0];
    const preventDefault = vi.fn();

    expect(props.onNavigate).toBeTypeOf("function");

    act(() => {
      props.onNavigate?.({ preventDefault });
    });

    expect(preventDefault).toHaveBeenCalledOnce();

    expect(navigation.navigate).toHaveBeenCalledExactlyOnceWith("/books/sample-book/chapters/3");
  });

  it.each([true, false])("preserves prefetch=%s", (prefetch) => {
    render(
      <ReaderChapterLink href="/books/sample-book/chapters/3" prefetch={prefetch}>
        Next chapter
      </ReaderChapterLink>,
    );

    const call = vi.mocked(Link).mock.calls[0];
    if (!call) throw new Error("Expected Link to be rendered");

    const props = call[0];

    expect(props.prefetch).toBe(prefetch);
  });
});
