"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { useStaffSession } from "../hooks/use-staff-session";
import { StaffActivity } from "./staff-activity";

/**
 * Shows a staff screen only to a signed-in person and sends everyone else to the login. It spares people a useless
 * screen; what they may read or change is decided by the backend services.
 */
export function StaffGate({ children }: Readonly<{ children: ReactNode }>) {
  const t = useTranslations("auth.home");
  const state = useStaffSession();

  if (state.kind === "loading") {
    return (
      <p role="status" className="text-fg-muted">
        {t("loading")}
      </p>
    );
  }
  if (state.kind === "unavailable") {
    return (
      <p role="alert" className="text-danger">
        {t("problems.unavailable")}
      </p>
    );
  }
  return (
    <>
      <StaffActivity />
      {children}
    </>
  );
}
