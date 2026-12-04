"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError } from "@/shared/lib/api";
import * as authApi from "../api/auth-api";
import type { StaffSession } from "../model/session";

const LOGIN_PATH = "/login";

/** A refused request (not an unreachable service): without a valid cookie Auth answers 401, or 403 from its CSRF check. */
function isSignedOut(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 401 || error.status === 403);
}

export type StaffSessionState =
  | { kind: "loading" }
  | { kind: "ready"; session: StaffSession }
  | { kind: "unavailable" };

/**
 * Asks the Auth service for the session instead of trusting anything the browser holds: no session (or one still
 * waiting for its second factor or a new password) sends the person to the login.
 */
export function useStaffSession(): StaffSessionState {
  const router = useRouter();
  const [state, setState] = useState<StaffSessionState>({ kind: "loading" });

  useEffect(() => {
    let active = true;
    // The access cookie lives only a few minutes while the session itself lasts longer, so an answer of 401 or 403 first
    // tries the refresh cookie; only when that is refused as well is the person really signed out.
    authApi
      .getSession()
      .catch((error: unknown) => {
        if (isSignedOut(error)) return authApi.refresh();
        throw error;
      })
      .then((session) => {
        if (!active) return;
        if (session.status !== "AUTHENTICATED") router.replace(LOGIN_PATH);
        else setState({ kind: "ready", session });
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (isSignedOut(error)) router.replace(LOGIN_PATH);
        else setState({ kind: "unavailable" });
      });
    return () => {
      active = false;
    };
  }, [router]);

  return state;
}
