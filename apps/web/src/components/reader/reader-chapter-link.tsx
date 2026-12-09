"use client";

import { ComponentProps } from "react";
import { Link } from "@/i18n/navigation";
import { useReaderNavigation } from "@/components/reader/reader-navigation-provider";

type ReaderChapterLinkProps = Omit<ComponentProps<typeof Link>, "href" | "onNavigate"> & {
  href: string;
};

export function ReaderChapterLink({ href, ...props }: ReaderChapterLinkProps) {
  const { navigate } = useReaderNavigation();

  return (
    <Link
      {...props}
      href={href}
      onNavigate={(event) => {
        event.preventDefault();
        navigate(href);
      }}
    />
  );
}
