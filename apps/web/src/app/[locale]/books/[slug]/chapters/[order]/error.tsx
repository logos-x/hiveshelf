"use client";

import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { Link } from "@/i18n/navigation";

type ChapterErrorProps = {
  error: unknown;
  retry: () => void;
};

export default function ChapterError({ retry }: ChapterErrorProps) {
  const t = useTranslations("reader.error");
  const [isPending, startTransition] = useTransition();

  function handleRetry() {
    startTransition(() => {
      retry();
    });
  }

  return (
    <main className="mx-auto flex min-h-[60vh] w-full max-w-xl flex-col items-center justify-center gap-4 px-4 py-12 text-center">
      <h1 className="text-2xl font-bold">{t("title")}</h1>

      <p className="text-muted-foreground">{t("description")}</p>

      <div className="flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={handleRetry}
          disabled={isPending}
          aria-busy={isPending}
          className="rounded-lg border px-4 py-2 hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-4 disabled:cursor-wait disabled:opacity-60"
        >
          {isPending ? t("retrying") : t("retry")}
        </button>

        <Link
          href="/"
          className="inline-block rounded-lg border px-4 py-2 underline underline-offset-4 hover:bg-muted focus-visible:outline-2 focus-visible: outline-offset-4"
        >
          {t("backToHome")}
        </Link>
      </div>

      <p role="status" className="sr-only">
        {isPending ? t("retrying") : ""}
      </p>
    </main>
  );
}
