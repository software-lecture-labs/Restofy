"use client";

import { useMenuText } from "../i18n/use-menu-text";
import type { AvailabilityView } from "../model/format";

const TONE: Record<AvailabilityView, string> = {
  available: "border-line bg-surface-muted text-fg",
  outOfStock: "border-danger/40 text-danger",
  temporarilyClosed: "border-danger/40 text-danger",
  unavailable: "border-line text-fg-muted",
};

/** The stock state in words (never colour alone); an orderable product shows a quiet "available" label. */
export function AvailabilityBadge({ view }: Readonly<{ view: AvailabilityView }>) {
  const t = useMenuText();
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${TONE[view]}`}>
      <span aria-hidden="true" className={`size-1.5 rounded-full ${view === "available" ? "bg-brand" : "bg-current"}`} />
      {t(`availability.${view}`)}
    </span>
  );
}
