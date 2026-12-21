import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

export default async function TermsPage() {
  const t = await getTranslations("auth.register");

  return (
    <main className="mx-auto w-full max-w-md space-y-4 px-4 py-10">
      <h1 className="text-2xl font-semibold">{t("termsTitle")}</h1>
      <p>{t("termsBody")}</p>
      <Link href="/register" className="underline">
        {t("backToRegister")}
      </Link>
    </main>
  );
}
