import { afterEach, describe, expect, it } from "vitest";
import { shouldHandleChapterArrow } from "./reader-keyboard";

function checkFromElement(element: Element, options: KeyboardEventInit = {}): boolean {
  if (!element.isConnected) document.body.append(element);

  let result = false;

  element.addEventListener(
    "keydown",
    (event) => {
      result = shouldHandleChapterArrow(event as KeyboardEvent);
    },
    { once: true },
  );

  element.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      cancelable: true,
      ...options,
    }),
  );

  return result;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("shouldHandleChapterArrow", () => {
  it.each(["ArrowLeft", "ArrowRight"])("allows %s outside input fields", (key) => {
    expect(checkFromElement(document.createElement("div"), { key })).toBe(true);
  });

  it("ignores other keys", () => {
    expect(checkFromElement(document.createElement("div"), { key: "ArrowDown" })).toBe(false);
  });

  it.each(["input", "textarea", "select"])("ignores arrow keys inside %s", (tag) => {
    expect(checkFromElement(document.createElement(tag))).toBe(false);
  });

  it("ignores descendants of a contenteditable element", () => {
    const editor = document.createElement("div");
    editor.setAttribute("contenteditable", "true");

    const child = document.createElement("span");
    editor.append(child);
    document.body.append(editor);

    expect(checkFromElement(child)).toBe(false);
  });

  it.each(["textbox", "searchbox", "combobox", "slider", "spinbutton"])(
    "ignores custom controls with role %s",
    (role) => {
      const control = document.createElement("div");
      control.setAttribute("role", role);

      expect(checkFromElement(control)).toBe(false);
    },
  );

  it.each([
    { altKey: true },
    { ctrlKey: true },
    { metaKey: true },
    { shiftKey: true },
    { repeat: true },
    { isComposing: true },
  ])("ignores events with %j", (options) => {
    expect(checkFromElement(document.createElement("div"), options)).toBe(false);
  });

  it("ignores events already handled by another component", () => {
    const event = new KeyboardEvent("keydown", {
      key: "ArrowRight",
      cancelable: true,
    });

    event.preventDefault();

    expect(shouldHandleChapterArrow(event)).toBe(false);
  });
});
