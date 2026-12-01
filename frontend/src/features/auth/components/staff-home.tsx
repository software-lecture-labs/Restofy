"use client";

import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Button } from "@/shared/components/ui/button";
import { staffStartPaths } from "../config/staff-roles";
import { useSignOut } from "../hooks/use-sign-out";
import { useStaffSession } from "../hooks/use-staff-session";
import { AuthShell } from "./auth-shell";
import { PasswordChangeSection } from "./password-change-section";
import { RecoveryRenewal } from "./recovery-renewal";

const LOGIN_PATH = "/login";

/**
 * The account page of a signed-in person: the session, the password, the recovery codes of an admin, the sign-out
 * and the way to the panel.
 */
export function StaffHome() {
  const t = useTranslations("auth.home");
  const tRoles = useTranslations("auth.roles");
  const format = useFormatter();
  const router = useRouter();
  const state = useStaffSession();
  const { signOut, signingOut } = useSignOut();

  const when = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short" });

  return (
    <AuthShell>
      <div className="flex flex-col gap-5" aria-live="polite">
        <h1 className="text-2xl font-semibold text-fg">{t("heading")}</h1>

        {state.kind === "loading" ? <p className="text-fg-muted">{t("loading")}</p> : null}

        {state.kind === "unavailable" ? (
          <p role="alert" className="text-sm text-danger">
            {t("problems.unavailable")}
          </p>
        ) : null}

        {state.kind === "ready" ? (
          <>
            <dl className="flex flex-col gap-3 text-sm">
              <div>
                <dt className="text-fg-muted">{t("role")}</dt>
                <dd className="font-medium text-fg">{tRoles(state.session.role)}</dd>
              </div>
              <div>
                <dt className="text-fg-muted">{t("idleExpiresAt")}</dt>
                <dd className="font-medium text-fg">{when(state.session.idleExpiresAt)}</dd>
              </div>
              <div>
                <dt className="text-fg-muted">{t("absoluteExpiresAt")}</dt>
                <dd className="font-medium text-fg">{when(state.session.absoluteExpiresAt)}</dd>
              </div>
            </dl>
            <Link
              href={staffStartPaths[state.session.role]}
              className="flex min-h-11 items-center justify-center rounded-lg border border-line px-4 text-sm font-medium text-fg hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text"
            >
              {t("panel")}
            </Link>
            <PasswordChangeSection onSignedOut={() => router.replace(LOGIN_PATH)} />
            {state.session.role === "ADMIN" ? <RecoveryRenewal onSignedOut={() => router.replace(LOGIN_PATH)} /> : null}
          </>
        ) : null}

        <Button type="button" onClick={signOut} disabled={signingOut || state.kind === "loading"}>
          {signingOut ? t("signingOut") : t("signOut")}
        </Button>
      </div>
    </AuthShell>
  );
}
