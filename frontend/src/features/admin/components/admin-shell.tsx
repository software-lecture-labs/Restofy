import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { RestofyLogo } from "@/shared/components/brand/restofy-logo";
import { AccountControls } from "./account-controls";
import { AdminBreadcrumb } from "./admin-breadcrumb";
import { AdminNav } from "./admin-nav";
import { SidebarClock } from "./sidebar-clock";

const CONTENT_ID = "admin-content";

/**
 * The frame of every admin page. Large screens: a sidebar with the logo, the clock, the sections and the account, and
 * the page next to it. Small screens: the logo and the account on top, the page, the sections at the bottom.
 */
export function AdminShell({ children }: Readonly<{ children: ReactNode }>) {
  const t = useTranslations("admin.layout");

  return (
    <div className="flex min-h-dvh flex-col bg-canvas text-fg lg:grid lg:grid-cols-[19rem_minmax(0,1fr)]">
      <a
        href={`#${CONTENT_ID}`}
        className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-20 focus:rounded-md focus:bg-surface focus:px-4 focus:py-2 focus:outline-2 focus:outline-brand-text"
      >
        {t("skipToContent")}
      </a>

      <header className="flex items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:sticky lg:top-4 lg:m-4 lg:me-0 lg:h-[calc(100dvh-2rem)] lg:flex-col lg:items-stretch lg:justify-start lg:gap-6 lg:rounded-3xl lg:border lg:border-line lg:bg-surface lg:px-0 lg:pt-7 lg:pb-4 lg:shadow-panel">
        <Link
          href="/admin"
          aria-label={t("home")}
          className="flex min-h-11 items-center rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text lg:self-center"
        >
          <RestofyLogo className="h-auto w-28 lg:w-48" />
        </Link>
        <SidebarClock />
        <AdminNav />
        <AccountControls />
      </header>

      <div className="flex min-w-0 flex-1 flex-col px-4 pb-28 sm:px-6 lg:p-4">
        <main
          id={CONTENT_ID}
          tabIndex={-1}
          className="flex flex-1 flex-col rounded-3xl border border-line bg-surface shadow-panel outline-none"
        >
          <AdminBreadcrumb />
          <div className="flex flex-1 flex-col p-5 lg:p-8">{children}</div>
        </main>
      </div>
    </div>
  );
}
