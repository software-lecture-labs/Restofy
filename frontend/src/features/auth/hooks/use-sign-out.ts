"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import * as authApi from "../api/auth-api";

const LOGIN_PATH = "/login";

/** Ends the session and goes to the login. */
export function useSignOut() {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    setFailed(false);
    try {
      await authApi.logout();
    } catch {
      setFailed(true);
      setSigningOut(false);
      return;
    }
    router.replace(LOGIN_PATH);
  }

  return { signOut, signingOut, failed };
}
