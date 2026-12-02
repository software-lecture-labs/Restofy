"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { staffStartPaths } from "../config/staff-roles";
import { useStaffSession } from "../hooks/use-staff-session";

/** Routes the root URL to the signed-in person's panel. */
export function StaffHome() {
  const t = useTranslations("auth.home");
  const router = useRouter();
  const state = useStaffSession();
  const destination = state.kind === "ready" ? staffStartPaths[state.session.role] : null;

  useEffect(() => {
    if (destination) router.replace(destination);
  }, [destination, router]);

  return (
    <main className="grid min-h-dvh place-items-center bg-canvas p-4 text-sm">
      {state.kind === "unavailable" ? (
        <p role="alert" className="text-danger">{t("problems.unavailable")}</p>
      ) : (
        <output className="block text-fg-muted">{t("loading")}</output>
      )}
    </main>
  );
}
