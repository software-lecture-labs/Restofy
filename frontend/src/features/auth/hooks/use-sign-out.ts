"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import * as authApi from "../api/auth-api";

const LOGIN_PATH = "/login";

/** Ends the session and goes to the login. */
export function useSignOut() {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    setSigningOut(true);
    // The login screen is the right place to land even when the Auth service cannot be reached just now.
    await authApi.logout().catch(() => undefined);
    router.replace(LOGIN_PATH);
  }

  return { signOut, signingOut };
}
