"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { IconButton } from "@/shared/components/ui/icon-button";
import { LineIcon } from "@/shared/components/ui/line-icon";
import { useTableTitle } from "../hooks/use-table-title";
import type { Arrival } from "../model/arrivals";
import { icons } from "./icons";
import { useWaiter } from "./waiter-context";

/** A card goes away by itself after this long; the counts on the tabs and tables stay. */
export const ARRIVAL_LIFETIME = 30_000;

const CLOSE_ICON = ["M6 6l12 12", "M18 6 6 18"];
const callIcons = { WAITER: icons.bell, HELP: icons.help, BILL: icons.bill } as const;

/**
 * Cards for what came in since the last look: a new call or an order that became ready. They sit in a corner, say in
 * words what happened, lead to the screen for it, and are read out by screen readers.
 */
export function ArrivalAlerts() {
  const t = useTranslations("waiter.arrivals");
  const { board } = useWaiter();
  const { arrivals, dismissArrival } = board;
  const latest = arrivals.at(-1);

  // Each card leaves on its own once its time is up.
  useEffect(() => {
    if (arrivals.length === 0) return;
    const oldest = Math.min(...arrivals.map(({ at }) => at));
    const timer = setTimeout(
      () => {
        for (const arrival of arrivals) {
          if (Date.now() - arrival.at >= ARRIVAL_LIFETIME - 50) dismissArrival(arrival.key);
        }
      },
      Math.max(0, oldest + ARRIVAL_LIFETIME - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [arrivals, dismissArrival]);

  return (
    <section
      aria-label={t("region")}
      className="pointer-events-none fixed inset-x-3 top-3 z-50 flex flex-col items-end gap-2 sm:inset-x-auto sm:end-5 sm:top-5 sm:w-[22rem]"
    >
      <p aria-live="polite" className="sr-only">
        {latest ? (
          <>
            {t(latest.kind === "call" ? "newCall" : "newReady")}: <ArrivalText arrival={latest} />
          </>
        ) : null}
      </p>
      {arrivals.map((arrival) => (
        <ArrivalCard key={arrival.key} arrival={arrival} onDismiss={() => dismissArrival(arrival.key)} />
      ))}
    </section>
  );
}

function ArrivalText({ arrival }: Readonly<{ arrival: Arrival }>) {
  const t = useTranslations("waiter");
  const titleOf = useTableTitle();
  const { board } = useWaiter();
  const table = board.tables?.find(({ id }) => id === arrival.tableId);
  const name = table ? titleOf(table) : t("calls.unknownTable");
  return arrival.kind === "call"
    ? t("arrivals.call", { table: name, type: t(`calls.type.${arrival.callType}`) })
    : t("arrivals.ready", { table: name, number: arrival.orderNumber });
}

function ArrivalCard({ arrival, onDismiss }: Readonly<{ arrival: Arrival; onDismiss: () => void }>) {
  const t = useTranslations("waiter.arrivals");
  const call = arrival.kind === "call";
  return (
    <div
      className={`pointer-events-auto flex w-full items-center gap-3 rounded-2xl border-2 bg-surface p-3 shadow-panel ${call ? "border-brand" : "w-card-ready"}`}
    >
      <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${call ? "w-tone-call" : "w-tone-ready"}`}>
        <LineIcon paths={call ? callIcons[arrival.callType] : icons.cloche} strokeWidth={2} className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold tracking-[0.08em] text-fg-muted uppercase">{t(call ? "newCall" : "newReady")}</p>
        <p className="font-semibold">
          <ArrivalText arrival={arrival} />
        </p>
      </div>
      <Link
        href={call ? "/admin/waiter/calls" : "/admin/waiter/queue"}
        onClick={onDismiss}
        className="inline-flex min-h-11 items-center rounded-xl px-3 font-bold text-brand-text hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-brand-text"
      >
        {t("show")}
      </Link>
      <IconButton icon={CLOSE_ICON} label={t("dismiss")} onClick={onDismiss} />
    </div>
  );
}
