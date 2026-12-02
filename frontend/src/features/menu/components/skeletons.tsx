"use client";

import { useMenuText } from "../i18n/use-menu-text";

const PULSE = "motion-safe:animate-pulse bg-surface-muted";

export function ProductGridSkeleton() {
  const t = useMenuText();
  return (
    <div>
      <output className="sr-only">{t("states.loading")}</output>
      <ul aria-hidden="true" className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <li key={i} className="overflow-hidden rounded-2xl border border-line bg-surface">
            <div className={`aspect-[4/3] ${PULSE}`} />
            <div className="space-y-3 p-4">
              <div className={`h-4 w-2/3 rounded ${PULSE}`} />
              <div className={`h-3 w-full rounded ${PULSE}`} />
              <div className={`h-5 w-1/4 rounded ${PULSE}`} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ProductDetailSkeleton() {
  const t = useMenuText();
  return (
    <div className="grid gap-8 md:grid-cols-2">
      <output className="sr-only">{t("states.loading")}</output>
      <div aria-hidden="true" className={`aspect-[4/3] rounded-2xl ${PULSE}`} />
      <div aria-hidden="true" className="space-y-4">
        <div className={`h-8 w-3/4 rounded ${PULSE}`} />
        <div className={`h-6 w-1/4 rounded ${PULSE}`} />
        <div className={`h-24 w-full rounded ${PULSE}`} />
      </div>
    </div>
  );
}
