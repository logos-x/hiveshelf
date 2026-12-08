import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

export default async function ChapterNotFound() {
  const t = await getTranslations("reader.notFound");

  return (
    <main className="mx-auto flex min-h-[60vh] w-full max-w-xl flex-col items-center justify-center gap-4 px-4 py-12 text-center">
      <h1 className="text-2xl font-bold">{t("title")}</h1>

      <p className="text-foreground">{t("description")}</p>

      <Link
        href="/"
        className="inline-block rounded-lg border px-4 py-2 underline underline-offset-4 hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-4"
      >
        {t("backToHome")}
      </Link>
    </main>
  );
}
