import type { BookDetail } from "@hiveshelf/shared";
import { cleanup, fireEvent, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useReaderKeyboard } from "./use-reader-keyboard";

const navigation = vi.hoisted(() => ({
  navigate: vi.fn(),
  isPending: false,
}));

vi.mock("./reader-navigation-provider", () => ({
  useReaderNavigation: () => navigation,
}));

const chapters: BookDetail["chapters"] = [1, 3, 5].map((order) => ({
  chapterId: `00000000-0000-4000-8000-${String(order).padStart(12, "0")}`,
  slug: `chapter-${order}`,
  order,
  title: `Chapter ${order}`,
}));

function renderKeyboard(currentOrder: number) {
  return renderHook(
    ({ order }) =>
      useReaderKeyboard({
        slug: "sample-book",
        chapters,
        currentOrder: order,
      }),
    {
      initialProps: { order: currentOrder },
    },
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  navigation.isPending = false;
  document.body.replaceChildren();
});

describe("useReaderKeyboard", () => {
  it.each([
    { key: "ArrowLeft", target: 1 },
    { key: "ArrowRight", target: 5 },
  ])("navigates with $key", ({ key, target }) => {
    renderKeyboard(3);

    fireEvent.keyDown(window, { key });

    expect(navigation.navigate).toHaveBeenCalledExactlyOnceWith(
      `/books/sample-book/chapters/${target}`,
    );
  });

  it.each([
    { order: 1, key: "ArrowLeft" },
    { order: 5, key: "ArrowRight" },
  ])("does not navigate past chapter $order", ({ order, key }) => {
    renderKeyboard(order);

    fireEvent.keyDown(window, { key });

    expect(navigation.navigate).not.toHaveBeenCalled();
  });

  it("uses the updated current chapter after rerender", () => {
    const { rerender } = renderKeyboard(1);

    rerender({ order: 3 });

    fireEvent.keyDown(window, { key: "ArrowRight" });

    expect(navigation.navigate).toHaveBeenCalledExactlyOnceWith("/books/sample-book/chapters/5");
  });

  it("does not navigate while a dialog is open", () => {
    renderKeyboard(3);

    const dialog = document.createElement("dialog");
    dialog.setAttribute("open", "");
    document.body.append(dialog);

    fireEvent.keyDown(window, { key: "ArrowRight" });

    expect(navigation.navigate).not.toHaveBeenCalled();
  });

  it("removes the keyboard listener after unmount", () => {
    const { unmount } = renderKeyboard(3);

    unmount();

    fireEvent.keyDown(window, { key: "ArrowRight" });

    expect(navigation.navigate).not.toHaveBeenCalled();
  });

  it("does not navigate while a chapter transition is pending", () => {
    navigation.isPending = true;

    renderKeyboard(3);

    fireEvent.keyDown(window, { key: "ArrowRight" });

    expect(navigation.navigate).not.toHaveBeenCalled();
  });
});
