"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { RestofyLogo } from "@/shared/components/brand/restofy-logo";
import { ThemeToggle } from "@/shared/components/theme/theme-toggle";
import { useCustomerRoutes } from "./customer-route-scope";
import { CartLink, NAV_LINK } from "./cart-link";

/** The frame of the customer screens: skip link, logo, navigation (menu, cart, orders) and the theme switch. */
export function CustomerShell({ children }: Readonly<{ children: ReactNode }>) {
  const routes = useCustomerRoutes();
  const t = useTranslations("order.nav");
  const pathname = usePathname();
  const current = (path: string) => (pathname === path || pathname.startsWith(`${path}/`) ? "page" : undefined);

  return (
    <div className="min-h-dvh bg-canvas text-fg">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-10 focus:rounded-xl focus:bg-surface focus:px-4 focus:py-3 focus:text-fg"
      >
        {t("skip")}
      </a>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
          <Link href={routes.menu} className="shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand">
            <RestofyLogo className="h-auto w-28" />
          </Link>
          <nav aria-label={t("label")} className="order-last flex w-full flex-wrap items-center gap-1 sm:order-none sm:w-auto">
            <Link href={routes.menu} className={NAV_LINK} aria-current={current(routes.menu)}>
              {t("menu")}
            </Link>
            <CartLink />
            <Link href={routes.orders} className={NAV_LINK} aria-current={current("/table/orders")}>
              {t("orders")}
            </Link>
          </nav>
          <ThemeToggle />
        </div>
      </header>
      <main id="content" className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6">
        {children}
      </main>
    </div>
  );
}
