"use client";

import type { BookDetail } from "@hiveshelf/shared";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { ListIcon, XIcon } from "@phosphor-icons/react";
import { TableOfContents } from "@/components/reader/table-of-contents";

type MobileTableOfContentsProps = {
  book: Pick<BookDetail, "slug" | "chapters" | "languageTag">;
  currentOrder: number;
};

export function MobileTableOfContents({ book, currentOrder }: MobileTableOfContentsProps) {
  const t = useTranslations("reader.navigation");
  const dialogId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  function openDrawer() {
    const dialog = dialogRef.current;

    if (!dialog || dialog.open) return;

    dialog.showModal();
    setIsOpen(true);
  }

  function closeDrawer() {
    dialogRef.current?.close();
  }

  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen]);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");

    function handleResize() {
      if (desktop.matches) {
        dialogRef.current?.close();
      }
    }

    desktop.addEventListener("change", handleResize);

    return () => {
      desktop.removeEventListener("change", handleResize);
    };
  }, []);

  return (
    <>
      <div className="border-b px-4 py-2 lg:hidden">
        <button
          type="button"
          onClick={openDrawer}
          aria-label={t("tableOfContents")}
          aria-haspopup="dialog"
          aria-controls={dialogId}
          aria-expanded={isOpen}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <ListIcon size={20} aria-hidden="true" />
          {t("tableOfContents")}
        </button>
      </div>

      <dialog
        ref={dialogRef}
        id={dialogId}
        aria-label={t("tableOfContents")}
        onClose={() => setIsOpen(false)}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;

          event.preventDefault();
          event.stopPropagation();
          closeDrawer();
        }}
        className="fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-[min(22rem,90vw)] max-w-none border-0 border-r bg-background p-0 text-foreground shadow-xl backdrop:bg-black/40"
      >
        <div className="flex h-full min-h-0 flex-col">
          <div className="flex shrink-0 justify-end border-b px-3 py-2">
            <button
              type="button"
              onClick={closeDrawer}
              aria-label={t("closeTableOfContents")}
              className="inline-flex size-11 items-center justify-center rounded-lg hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <XIcon size={20} aria-hidden="true" />
            </button>
          </div>

          <div className="min-h-0 flex-1">
            {isOpen && (
              <TableOfContents
                slug={book.slug}
                chapters={book.chapters}
                currentOrder={currentOrder}
                languageTag={book.languageTag}
                onNavigate={closeDrawer}
              />
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}
