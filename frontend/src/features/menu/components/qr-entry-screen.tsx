"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError } from "@/shared/lib/api";
import { forgetGuestProof, rememberGuestProof } from "../api/guest-session";
import { openQrSession, takeQrToken } from "../api/qr-entry";
import { useMenuText } from "../i18n/use-menu-text";
import { StatePanel } from "./state-panel";

type Failure = "invalid" | "limited" | "unavailable" | "unknown";
type Answer = { restaurantId: string; csrfToken: unknown } | { error: Failure };

function failureOf(error: unknown): Failure {
  const status = error instanceof ApiError ? error.status : 0;
  if ([400, 403, 404, 409, 410].includes(status)) return "invalid";
  if (status === 429) return "limited";
  if (status === 503) return "unavailable";
  return "unknown";
}

export function QrEntryScreen() {
  const router = useRouter();
  const t = useMenuText();
  const [failure, setFailure] = useState<Failure | null>(null);
  // Only the newest scan counts: an older answer that arrives late is dropped, and its request is aborted.
  const latest = useRef(0);
  const pending = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  const started = useRef(false);

  const open = useCallback(
    (token: string | null) => {
      const id = ++latest.current;
      pending.current?.abort();
      forgetGuestProof();
      const controller = new AbortController();
      pending.current = controller;
      const answer: Promise<Answer> = token
        ? openQrSession(token, controller.signal).then<Answer, Answer>(
            (opened) => opened,
            (error: unknown) => ({ error: failureOf(error) }),
          )
        : Promise.resolve({ error: "invalid" });
      void answer.then((result) => {
        if (!mounted.current || id !== latest.current) return;
        if ("restaurantId" in result) {
          rememberGuestProof(result.csrfToken);
          router.replace(`/menu/${result.restaurantId}`);
        } else {
          setFailure(result.error);
        }
      });
    },
    [router],
  );

  useEffect(() => {
    mounted.current = true;
    // StrictMode runs this effect twice; the fragment is consumed once, so the scan is sent once.
    if (!started.current) {
      started.current = true;
      open(takeQrToken());
    }
    // Scanning another QR in the same tab only changes the fragment; the page is not reloaded.
    const onHashChange = () => {
      if (!window.location.hash) return;
      const token = takeQrToken();
      setFailure(null);
      open(token);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => {
      mounted.current = false;
      window.removeEventListener("hashchange", onHashChange);
    };
  }, [open]);

  return (
    <main className="mx-auto min-h-dvh max-w-xl bg-canvas px-4 py-12 text-fg">
      <h1 className="mb-6 text-2xl font-semibold">{t("entry.title")}</h1>
      {failure
        ? <StatePanel role="alert" title={t("entry.failed")} text={t(`entry.${failure}`)} />
        : <p role="status">{t("entry.loading")}</p>}
    </main>
  );
}
