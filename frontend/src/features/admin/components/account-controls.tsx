"use client";

import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { StaffAccountDialog, useSignOut } from "@/features/auth";
import { ThemeToggle } from "@/shared/components/theme/theme-toggle";
import { Button } from "@/shared/components/ui/button";
import { Dialog } from "@/shared/components/ui/dialog";
import { LineIcon } from "@/shared/components/ui/line-icon";

const MENU_ID = "admin-account-menu";
const ACCOUNT_ICON = ["M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M4.5 20a7.5 7.5 0 0 1 15 0"];
const SIGN_OUT_ICON = ["M14 4H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h8", "M10 12h10", "M16.5 8.5 20 12l-3.5 3.5"];

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text";
const row = `flex min-h-11 w-full items-center gap-3 rounded-xl px-3 hover:bg-surface-muted ${focus}`;

function SignOutDialog({ onClose }: Readonly<{ onClose: () => void }>) {
  const t = useTranslations("admin.layout");
  const { signOut, signingOut, failed } = useSignOut();
  const idleLabel = failed ? "signOutRetry" : "signOut";
  const label = signingOut ? "signingOut" : idleLabel;

  return (
    <Dialog title={t("signOutTitle")} busy={signingOut} onClose={onClose}>
      {failed ? <p role="alert" className="mt-3 text-sm text-danger">{t("signOutFailed")}</p> : null}
      <div className="mt-5 grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={onClose}
          disabled={signingOut}
          className={`min-h-12 rounded-2xl border border-line px-3 text-sm font-semibold hover:bg-surface-muted disabled:opacity-60 ${focus}`}
        >
          {t("signOutCancel")}
        </button>
        <Button className="h-auto min-h-12 px-3 text-sm" onClick={signOut} disabled={signingOut}>
          {t(label)}
        </Button>
      </div>
    </Dialog>
  );
}

/**
 * The account menu with account details, the theme and the sign-out: at the foot of the sidebar, or next to the logo
 * on small screens. The browser closes the popover on Escape and on a click outside.
 */
export function AccountControls() {
  const t = useTranslations("admin.layout");
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [openDialog, setOpenDialog] = useState<"details" | "signOut" | null>(null);

  function showDialog(dialog: "details" | "signOut") {
    menu.current?.hidePopover?.();
    // The dialog restores focus to the visible account button when it closes.
    trigger.current?.focus();
    setOpenDialog(dialog);
  }

  return (
    <div className="lg:border-t lg:border-line lg:px-4 lg:pt-4">
      <button
        ref={trigger}
        type="button"
        popoverTarget={MENU_ID}
        className={`flex size-11 items-center justify-center gap-3 rounded-full border border-line bg-surface text-sm font-medium hover:border-brand hover:text-brand-text lg:w-full lg:justify-start lg:px-4 ${focus}`}
      >
        <LineIcon paths={ACCOUNT_ICON} className="size-5 shrink-0" />
        <span className="sr-only lg:not-sr-only">{t("account")}</span>
        <LineIcon paths={["M7 14l5-5 5 5"]} className="ms-auto hidden size-4 shrink-0 lg:block" />
      </button>

      <div
        ref={menu}
        id={MENU_ID}
        popover="auto"
        className="absolute inset-auto end-4 top-17 m-0 w-64 rounded-2xl border border-line bg-surface p-2 text-sm font-medium text-fg shadow-panel sm:end-6 lg:fixed lg:start-8 lg:end-auto lg:top-auto lg:bottom-21"
      >
        <button type="button" aria-haspopup="dialog" onClick={() => showDialog("details")} className={row}>
          <LineIcon paths={ACCOUNT_ICON} className="size-5 shrink-0" />
          {t("accountPage")}
        </button>
        <div className="flex min-h-14 items-center justify-between ps-3 pe-1">
          {t("theme")}
          <ThemeToggle />
        </div>
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => showDialog("signOut")}
          className={`${row} hover:text-danger`}
        >
          <LineIcon paths={SIGN_OUT_ICON} className="size-5 shrink-0" />
          {t("signOut")}
        </button>
      </div>
      {openDialog === "details" ? <StaffAccountDialog title={t("accountPage")} onClose={() => setOpenDialog(null)} /> : null}
      {openDialog === "signOut" ? <SignOutDialog onClose={() => setOpenDialog(null)} /> : null}
    </div>
  );
}
