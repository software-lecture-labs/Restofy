"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/shared/components/ui/button";
import { ApiError, forgetGuestCsrfToken, rememberGuestCsrfToken } from "@/shared/lib/api";
import { customerRoutes } from "../config/routes";
import { openTableSession } from "./menu-api";

/** TEMPORARY (see README.md). Where the temporary menu finds out which restaurant's menu to ask for. Not a credential. */
export const RESTAURANT_KEY = "restofy.temporary.restaurantId";

const TOKEN_FRAGMENT = /^#token=([A-Za-z0-9_-]{43})$/;

type Problem = "missing" | "failed" | "rateLimited" | "unavailable";

function problemOf(error: unknown): Problem {
  if (!(error instanceof ApiError)) return "unavailable";
  // The QR service answers 429 both for too many scans and for a table that already has its maximum of guests.
  if (error.status === 429) return "rateLimited";
  if (error.status === 0 || error.status >= 500) return "unavailable";
  return "failed";
}

/**
 * TEMPORARY stand-in for the QR customer page. The QR code opens this page with the table token in the URL fragment
 * (#token=...), which the browser never sends to a server and which is removed from the address bar before anything
 * else happens. Opening the session sets the guest cookie; the page then continues to the menu.
 */
export function TableEntry() {
  const t = useTranslations("tableEntry");
  const router = useRouter();
  const [problem, setProblem] = useState<Problem | null>(null);
  const [attempt, setAttempt] = useState(0);
  const token = useRef<string | null>(null);

  useEffect(() => {
    // The fragment is read and removed once; a retry or a development re-run reuses the token kept in memory only.
    const match = TOKEN_FRAGMENT.exec(window.location.hash);
    if (match) {
      token.current = match[1];
      window.history.replaceState(null, "", window.location.pathname);
    }
    const qrToken = token.current;
    if (!qrToken) {
      setProblem("missing");
      return;
    }

    let active = true;
    setProblem(null);
    forgetGuestCsrfToken();
    openTableSession(qrToken)
      .then((opened) => {
        rememberGuestCsrfToken(opened.csrfToken);
        sessionStorage.setItem(RESTAURANT_KEY, opened.tableSession.restaurantId);
        router.replace(customerRoutes.menu);
      })
      .catch((error: unknown) => {
        if (active) setProblem(problemOf(error));
      });
    return () => {
      active = false;
    };
  }, [attempt, router]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-4 py-10">
      <h1 className="text-2xl font-semibold text-fg">{t("heading")}</h1>
      {problem === null ? (
        <p role="status" className="text-fg-muted">
          {t("loading")}
        </p>
      ) : (
        <>
          <p role="alert" className="text-danger">
            {t(problem)}
          </p>
          {problem === "unavailable" || problem === "rateLimited" ? (
            <Button onClick={() => setAttempt((count) => count + 1)}>{t("retry")}</Button>
          ) : null}
        </>
      )}
    </main>
  );
}
