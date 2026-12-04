"use client";

import { useTranslations } from "next-intl";

/** Shown when the guest session is gone: nothing about the cart or orders may be shown or changed without a new scan. */
export function SessionEnded() {
  const t = useTranslations("order.session");

  return (
    <section role="alert" className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-6">
      <h1 className="text-xl font-semibold text-fg">{t("endedHeading")}</h1>
      <p className="text-fg-muted">{t("endedHint")}</p>
    </section>
  );
}
