"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError } from "@/shared/lib/api";
import { openQrSession, takeQrToken } from "../api/qr-entry";
import { useMenuText } from "../i18n/use-menu-text";
import { StatePanel } from "./state-panel";

type Result = { restaurantId: string } | { error: "invalid" | "limited" | "unavailable" | "unknown" };

export function QrEntryScreen() {
  const router = useRouter();
  const t = useMenuText();
  const operation = useRef<Promise<Result> | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    let active = true;
    if (operation.current === null) {
      const token = takeQrToken();
      operation.current = token
        ? openQrSession(token).then<Result, Result>(
            (restaurantId) => ({ restaurantId }),
            (error: unknown) => {
              const status = error instanceof ApiError ? error.status : 0;
              if ([400, 403, 404, 409, 410].includes(status)) return { error: "invalid" };
              if (status === 429) return { error: "limited" };
              if (status === 503) return { error: "unavailable" };
              return { error: "unknown" };
            },
          )
        : Promise.resolve({ error: "invalid" });
    }
    operation.current.then((answer) => {
      if (!active) return;
      if ("restaurantId" in answer) router.replace(`/menu/${answer.restaurantId}`);
      else setResult(answer);
    });
    return () => { active = false; };
  }, [router]);

  return (
    <main className="mx-auto min-h-dvh max-w-xl bg-canvas px-4 py-12 text-fg">
      <h1 className="mb-6 text-2xl font-semibold">{t("entry.title")}</h1>
      {result && "error" in result
        ? <StatePanel role="alert" title={t("entry.failed")} text={t(`entry.${result.error}`)} />
        : <p role="status">{t("entry.loading")}</p>}
    </main>
  );
}
