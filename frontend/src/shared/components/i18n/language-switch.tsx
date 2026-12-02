"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import type { Locale } from "@/shared/lib/i18n/config";
import { setLocale } from "@/shared/lib/i18n/actions";

/** Switches the interface language through the platform's own locale action, then refreshes the page texts. */
export function LanguageSwitch({ className = "" }: Readonly<{ className?: string }> = {}) {
  const t = useTranslations("languageSwitch");
  const locale = useLocale();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const target: Locale = locale === "tr" ? "en" : "tr";

  return (
    <button
      type="button"
      disabled={pending}
      lang={target}
      aria-label={t("label", { language: t(target) })}
      onClick={() =>
        startTransition(async () => {
          await setLocale(target);
          router.refresh();
        })
      }
      className={`grid h-11 min-w-11 place-items-center rounded-full border border-line bg-surface/80 px-3 text-sm font-semibold uppercase text-fg hover:border-brand hover:text-brand-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-60 ${className}`}
    >
      {target}
    </button>
  );
}
