"use client";

import type { ReactNode } from "react";
import { useMenuText } from "../i18n/use-menu-text";
import { MenuHeader } from "./menu-header";

/** Page frame: skip link, header and the main landmark. */
export function MenuShell({ restaurantRef, children }: Readonly<{ restaurantRef: string; children: ReactNode }>) {
  const t = useMenuText();
  return (
    <div className="min-h-dvh bg-canvas text-fg">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-10 focus:rounded-full focus:bg-brand focus:px-4 focus:py-2 focus:text-brand-fg"
      >
        {t("skipLink")}
      </a>
      <MenuHeader homeHref={`/menu/${encodeURIComponent(restaurantRef)}`} />
      <main id="main" className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
        {children}
      </main>
    </div>
  );
}
