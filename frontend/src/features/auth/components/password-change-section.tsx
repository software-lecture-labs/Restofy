import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ApiError } from "@/shared/lib/api";
import * as authApi from "../api/auth-api";
import { AccountSecurityAction } from "./account-security-action";
import { PasswordChangeForm } from "./password-change-form";

const LOCK_ICON = ["M7 11V7a5 5 0 0 1 10 0v4", "M5 11h14v10H5z", "M12 15v2"];

/** Keys under auth.passwordChange.problems in the message files. */
type ChangeProblem = "rejected" | "tooManyAttempts" | "unavailable";

function isSignedOut(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 401 || error.status === 403);
}

type PasswordChangeSectionProps = Readonly<{
  /** Called when the session turns out to be gone, so the page can send the person to the login. */
  onSignedOut: () => void;
  onPendingChange?: (pending: boolean) => void;
}>;

/** Any signed-in person replaces their own password here. This session stays open; the others end. */
export function PasswordChangeSection({ onSignedOut, onPendingChange }: PasswordChangeSectionProps) {
  const t = useTranslations("auth.passwordChange");
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<ChangeProblem | null>(null);

  function close() {
    setOpen(false);
    setProblem(null);
  }

  async function submit(currentPassword: string, newPassword: string) {
    setPending(true);
    onPendingChange?.(true);
    setProblem(null);
    try {
      // The access cookie lives only a few minutes: renew it first, so a 401 below really means signed out.
      await authApi.getSession().catch((error: unknown) => {
        if (isSignedOut(error)) return authApi.refresh();
        throw error;
      });
      await authApi.changePassword(currentPassword, newPassword, locale === "en" ? "en" : "tr");
      setOpen(false);
      setDone(true);
    } catch (error) {
      if (isSignedOut(error)) onSignedOut();
      else if (error instanceof ApiError && error.status === 400) setProblem("rejected");
      else if (error instanceof ApiError && error.status === 429) setProblem("tooManyAttempts");
      else setProblem("unavailable");
    } finally {
      setPending(false);
      onPendingChange?.(false);
    }
  }

  return (
    <div>
      <AccountSecurityAction
        label={t("open")}
        icon={LOCK_ICON}
        expanded={open}
        disabled={pending}
        onClick={() => {
          if (open) close();
          else {
            setDone(false);
            setOpen(true);
          }
        }}
      />
      {done ? (
        <output className="block px-3 pb-2 text-sm leading-relaxed text-fg-muted">
          {t("done")}
        </output>
      ) : null}
      {open ? (
        <div className="flex flex-col gap-3 border-t border-line px-3 py-4">
          <p className="text-sm leading-relaxed text-fg-muted">{t("homeHint")}</p>
          <PasswordChangeForm
            onSubmit={submit}
            onCancel={close}
            cancelLabel={t("cancel")}
            pending={pending}
            problem={problem ? t(`problems.${problem}`) : undefined}
          />
        </div>
      ) : null}
    </div>
  );
}
