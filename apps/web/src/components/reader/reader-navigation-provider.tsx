"use client";

import { createContext, ReactNode, useCallback, useContext, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { useTranslations } from "next-intl";

type ReaderNavigationProviderValue = {
  isPending: boolean;
  navigate: (href: string) => void;
};

const ReaderNavigationContext = createContext<ReaderNavigationProviderValue | null>(null);

export function ReaderNavigationProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const t = useTranslations("reader");
  const [isPending, startTransition] = useTransition();

  const navigate = useCallback(
    (href: string) => {
      startTransition(() => {
        router.push(href, { scroll: true });
      });
    },
    [router, startTransition],
  );

  return (
    <ReaderNavigationContext.Provider value={{ isPending, navigate }}>
      <div role="status" className="sr-only">
        {isPending ? t("loading") : ""}
      </div>

      {isPending && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 z-50 h-1.5 overflow-hidden bg-amber-500/15"
        >
          <div className="reader-navigation-progress h-full w-1/3 rounded-full bg-amber-500" />
        </div>
      )}

      {children}
    </ReaderNavigationContext.Provider>
  );
}

export function useReaderNavigation() {
  const context = useContext(ReaderNavigationContext);

  if (!context) {
    throw new Error("useReaderNavigation must be used within ReaderNavigationProvider");
  }

  return context;
}
