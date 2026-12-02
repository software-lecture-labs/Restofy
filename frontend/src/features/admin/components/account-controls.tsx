"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useSignOut } from "@/features/auth";
import { ThemeToggle } from "@/shared/components/theme/theme-toggle";
import { LineIcon } from "@/shared/components/ui/line-icon";

const MENU_ID = "admin-account-menu";
const ACCOUNT_ICON = ["M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M4.5 20a7.5 7.5 0 0 1 15 0"];
const SIGN_OUT_ICON = ["M14 4H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h8", "M10 12h10", "M16.5 8.5 20 12l-3.5 3.5"];

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text";
const row = `flex min-h-11 w-full items-center gap-3 rounded-xl px-3 hover:bg-surface-muted ${focus}`;

/**
 * The account menu with the account page, the theme and the sign-out: at the foot of the sidebar, or next to the logo
 * on small screens. The browser closes the popover on Escape and on a click outside.
 */
export function AccountControls() {
  const t = useTranslations("admin.layout");
  const { signOut, signingOut } = useSignOut();

  return (
    <div className="lg:border-t lg:border-line lg:px-4 lg:pt-4">
      <button
        type="button"
        popoverTarget={MENU_ID}
        className={`flex size-11 items-center justify-center gap-3 rounded-full border border-line bg-surface text-sm font-medium hover:border-brand hover:text-brand-text lg:w-full lg:justify-start lg:px-4 ${focus}`}
      >
        <LineIcon paths={ACCOUNT_ICON} className="size-5 shrink-0" />
        <span className="sr-only lg:not-sr-only">{t("account")}</span>
        <LineIcon paths={["M7 14l5-5 5 5"]} className="ms-auto hidden size-4 shrink-0 lg:block" />
      </button>

      <div
        id={MENU_ID}
        popover="auto"
        className="absolute inset-auto end-4 top-17 m-0 w-64 rounded-2xl border border-line bg-surface p-2 text-sm font-medium text-fg shadow-panel sm:end-6 lg:fixed lg:start-8 lg:end-auto lg:top-auto lg:bottom-21"
      >
        <Link href="/" className={row}>
          <LineIcon paths={ACCOUNT_ICON} className="size-5 shrink-0" />
          {t("accountPage")}
        </Link>
        <div className="flex min-h-14 items-center justify-between ps-3 pe-1">
          {t("theme")}
          <ThemeToggle />
        </div>
        <button
          type="button"
          onClick={signOut}
          disabled={signingOut}
          className={`${row} hover:text-danger disabled:opacity-60`}
        >
          <LineIcon paths={SIGN_OUT_ICON} className="size-5 shrink-0" />
          {signingOut ? t("signingOut") : t("signOut")}
        </button>
      </div>
    </div>
  );
}
