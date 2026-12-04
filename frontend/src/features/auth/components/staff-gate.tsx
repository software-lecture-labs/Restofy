"use client";

import { useTranslations } from "next-intl";
import { createContext, use, type ReactNode } from "react";
import type { StaffRole } from "../config/staff-roles";
import { useStaffSession } from "../hooks/use-staff-session";
import { StaffActivity } from "./staff-activity";

const StaffRoleContext = createContext<StaffRole | null>(null);

/**
 * The role of the person behind the gate, to leave out what they could not use anyway. It protects nothing: every
 * backend service checks the role itself.
 */
export function useStaffRole(): StaffRole | null {
  return use(StaffRoleContext);
}

/**
 * Shows a staff screen only to a signed-in person and sends everyone else to the login. It spares people a useless
 * screen; what they may read or change is decided by the backend services.
 */
export function StaffGate({ children }: Readonly<{ children: ReactNode }>) {
  const t = useTranslations("auth.home");
  const state = useStaffSession();

  if (state.kind === "loading") {
    return (
      <output className="block text-fg-muted">
        {t("loading")}
      </output>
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
    <StaffRoleContext value={state.session.role}>
      <StaffActivity />
      {children}
    </StaffRoleContext>
  );
}
