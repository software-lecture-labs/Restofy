"use client";

import { useTranslations } from "next-intl";
import { LineIcon } from "@/shared/components/ui/line-icon";
import { useTableTitle } from "../hooks/use-table-title";
import { LATE_AFTER_MINUTES, minutesSince, tableStateOf, type TableExtras, type TableState } from "../model/board";
import type { TableSummary } from "../model/types";
import { icons } from "./icons";
import { StatusTag, type Tone } from "./status-tag";

export const stateTones: Record<TableState, Tone> = {
  disabled: "info",
  pending: "info",
  bill: "call",
  call: "call",
  ready: "ready",
  cleaning: "clean",
  closing: "clean",
  occupied: "busy",
  free: "free",
};

/** The states that need someone get a band at the foot of the card; the others are told by the corner. */
const bandIcons: Partial<Record<TableState, readonly string[]>> = {
  disabled: icons.lock,
  pending: icons.hourglass,
  bill: icons.bill,
  call: icons.bell,
  ready: icons.cloche,
  cleaning: icons.sparkle,
  closing: icons.hourglass,
};

const cardLooks: Partial<Record<TableState, string>> = {
  bill: "w-card-call",
  call: "w-card-call",
  ready: "w-card-ready bg-surface",
  free: "border-dashed border-line",
  disabled: "border-dashed border-line opacity-70",
};

type TableCardProps = Readonly<{
  table: TableSummary;
  extras: TableExtras;
  now: number;
  onOpen: () => void;
}>;

/**
 * A table on the floor plan. Its number is the largest thing on it, so a waiter finds it across the room; what the
 * table needs is the band at its foot, in words and colour. Opens the table.
 */
export function TableCard({ table, extras, now, onOpen }: TableCardProps) {
  const t = useTranslations("waiter.tables");
  const titleOf = useTableTitle();
  const state = tableStateOf(table, extras);
  const title = titleOf(table);
  const numeral = !table.displayName?.trim() && /^\d/.test(table.tableNumber) ? table.tableNumber : null;
  const stayed = minutesSince(table.session?.openedAt, now);
  const readyWait = minutesSince(extras.ready?.oldestReadyAt, now);
  const callWait = minutesSince(extras.callSince, now);
  const help = state === "call" && extras.callTypes.includes("HELP") && !extras.callTypes.includes("WAITER");
  const label = help ? t("state.help") : t(`state.${state}`);
  const late = (state === "call" || state === "bill") && callWait !== null && callWait >= LATE_AFTER_MINUTES;

  let bandText = label;
  if (state === "ready" && extras.ready && readyWait !== null) {
    bandText = t("readyFor", { count: extras.ready.count, minutes: readyWait });
  } else if ((state === "call" || state === "bill") && callWait !== null) {
    bandText = t("callFor", { label, minutes: callWait });
  }
  const bandIcon = help ? icons.help : bandIcons[state];

  return (
    <button
      type="button"
      onClick={onOpen}
      className={`group flex min-h-36 flex-col overflow-hidden rounded-2xl border p-3.5 text-start shadow-[0_1px_2px_rgb(28_20_14/0.06)] transition-[border-color,transform] hover:-translate-y-0.5 hover:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text motion-reduce:transition-none motion-reduce:hover:translate-y-0 ${cardLooks[state] ?? "border-line bg-surface"} ${late ? "w-pulse" : ""}`}
    >
      <span className="sr-only">{title}</span>
      <span className="flex w-full items-start justify-between gap-2">
        {numeral ? (
          <span aria-hidden="true" className="flex flex-col leading-none">
            <span className="text-[0.6875rem] font-bold tracking-[0.12em] text-fg-muted uppercase">{t("eyebrow")}</span>
            <span className="w-display mt-1 text-[2.75rem] leading-[0.9] font-extrabold">{numeral}</span>
          </span>
        ) : (
          <span aria-hidden="true" className="w-display text-2xl leading-tight font-extrabold break-words">
            {title}
          </span>
        )}
        {!bandIcon && <StatusTag tone={stateTones[state]}>{label}</StatusTag>}
      </span>

      <span className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-sm text-fg-muted">
        {table.capacity !== null && (
          <span className="inline-flex items-center gap-1">
            <LineIcon paths={icons.people} className="size-4" />
            {t("capacity", { count: table.capacity })}
          </span>
        )}
        {stayed !== null && (
          <span className="inline-flex items-center gap-1">
            <LineIcon paths={icons.clock} className="size-4" />
            {t("stayed", { minutes: stayed })}
          </span>
        )}
        {table.activeOrderCount > 0 && (
          <span className="inline-flex items-center gap-1">
            <LineIcon paths={icons.receipt} className="size-4" />
            {t("activeOrders", { count: table.activeOrderCount })}
          </span>
        )}
      </span>

      {bandIcon && (
        <span
          className={`w-tone-${late ? "danger" : stateTones[state]} -mx-3.5 mt-auto -mb-3.5 flex items-center gap-2 px-3.5 py-2.5 text-sm font-bold`}
        >
          <LineIcon paths={bandIcon} strokeWidth={2} className="size-[18px] shrink-0" />
          <span className="min-w-0">{bandText}</span>
        </span>
      )}
    </button>
  );
}
