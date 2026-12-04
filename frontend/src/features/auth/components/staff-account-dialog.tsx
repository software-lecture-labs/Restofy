"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Dialog } from "@/shared/components/ui/dialog";
import { LineIcon } from "@/shared/components/ui/line-icon";
import { useStaffSession } from "../hooks/use-staff-session";
import { PasswordChangeSection } from "./password-change-section";
import { RecoveryRenewal } from "./recovery-renewal";
import { RoleIcon } from "./role-icon";

const CLOCK_ICON = ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z", "M12 6v6l4 2"];

type StaffAccountDialogProps = Readonly<{ title: string; onClose: () => void }>;

export function StaffAccountDialog({ title, onClose }: StaffAccountDialogProps) {
  const t = useTranslations("auth.home");
  const tRoles = useTranslations("auth.roles");
  const format = useFormatter();
  const router = useRouter();
  const state = useStaffSession();
  const [changingPassword, setChangingPassword] = useState(false);
  const [protectingRecoveryCodes, setProtectingRecoveryCodes] = useState(false);
  const onSignedOut = () => router.replace("/login");

  return (
    <Dialog title={title} closeLabel={t("close")} busy={changingPassword || protectingRecoveryCodes} onClose={onClose}>
      {state.kind === "loading" ? <output className="mt-3 block text-sm text-fg-muted">{t("loading")}</output> : null}
      {state.kind === "unavailable" ? (
        <p role="alert" className="mt-3 text-sm text-danger">{t("problems.unavailable")}</p>
      ) : null}
      {state.kind === "ready" ? (
        <div className="mt-3.5 flex flex-col gap-5">
          <div className="flex items-center gap-3 rounded-2xl border border-line bg-linear-to-r from-brand/10 to-surface-muted/40 p-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand/15 text-brand-text">
              <RoleIcon role={state.session.role} className="size-5" />
            </span>
            <dl className="flex min-w-0 flex-col items-start gap-1">
              <dt className="text-xs font-medium text-fg-muted">{t("role")}</dt>
              <dd className="rounded-full bg-surface px-2.5 py-0.5 text-sm font-semibold text-fg ring-1 ring-line">
                {tRoles(state.session.role)}
              </dd>
            </dl>
          </div>
          <section className="space-y-2">
            <h3 className="text-sm font-semibold">{t("security")}</h3>
            <div className="divide-y divide-line rounded-2xl border border-line bg-surface-muted/25 p-1">
              <PasswordChangeSection onSignedOut={onSignedOut} onPendingChange={setChangingPassword} />
              {state.session.role === "ADMIN" ? (
                <RecoveryRenewal onSignedOut={onSignedOut} onDismissBlockedChange={setProtectingRecoveryCodes} />
              ) : null}
            </div>
          </section>
          <section className="space-y-2 border-t border-line pt-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <LineIcon paths={CLOCK_ICON} className="size-4 text-fg-muted" />
              {t("session")}
            </h3>
            <dl className="grid gap-x-3 gap-y-2 min-[400px]:grid-cols-2">
              {(["idleExpiresAt", "absoluteExpiresAt"] as const).map((deadline) => (
                <div key={deadline}>
                  <dt className="text-xs leading-5 text-fg-muted">{t(deadline)}</dt>
                  <dd className="text-sm font-medium tabular-nums">
                    <time dateTime={state.session[deadline]}>
                      {format.dateTime(new Date(state.session[deadline]), { dateStyle: "medium", timeStyle: "short" })}
                    </time>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      ) : null}
    </Dialog>
  );
}
