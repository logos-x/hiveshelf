"use client";

import { useLinkStatus } from "next/link";
import { useLocale, useTranslations } from "next-intl";

export function ChapterLinkStatus() {
  const { pending } = useLinkStatus();
  const locale = useLocale();
  const t = useTranslations("reader");

  return (
    <span role="status" lang={locale} className="block min-h-5 text-sm text-muted-foreground">
      {pending ? t("loading") : ""}
    </span>
  );
}
