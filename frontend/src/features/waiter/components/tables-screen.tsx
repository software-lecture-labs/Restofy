"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { EmptyState } from "@/shared/components/ui/empty-state";
import { LineIcon } from "@/shared/components/ui/line-icon";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { useNow } from "../hooks/use-now";
import {
  callTypesByTable,
  countByFilter,
  matchesFilter,
  minutesSince,
  oldestOf,
  oldestOpenCallByTable,
  readyByTable,
  type TableExtras,
  type TableFilter,
} from "../model/board";
import type { TableSummary } from "../model/types";
import { icons } from "./icons";
import { TableCard } from "./table-card";
import { TableSheet } from "./table-sheet";
import { useWaiter } from "./waiter-context";

/** What needs a waiter now, as large tiles that are also the filters for it. */
const tiles = [
  { filter: "calls", icon: icons.bell, accent: "w-tone-call" },
  { filter: "ready", icon: icons.cloche, accent: "w-tone-ready" },
  { filter: "cleaning", icon: icons.sparkle, accent: "w-tone-clean" },
  { filter: "free", icon: icons.table, accent: "w-tone-free" },
] as const satisfies readonly { filter: TableFilter; icon: readonly string[]; accent: string }[];

const chips: readonly TableFilter[] = ["all", "occupied"];

/** All tables of the restaurant at a glance; one opens with its calls, orders and the closing of the table. */
export function WaiterTablesScreen() {
  const t = useTranslations("waiter.tables");
  const { board } = useWaiter();
  const now = useNow();
  const [filter, setFilter] = useState<TableFilter>("all");
  const [openId, setOpenId] = useState<string | null>(null);

  const tables = board.tables;
  if (tables === null) return board.problem ? null : <Loading label={t("loading")} />;

  const openCalls = board.openCalls ?? [];
  const awaiting = board.awaitingDelivery ?? [];
  const ready = readyByTable(awaiting);
  const callTypes = callTypesByTable(openCalls, tables);
  const callSince = oldestOpenCallByTable(openCalls, tables);
  const extrasOf = (table: TableSummary): TableExtras => ({
    ready: ready.get(table.id),
    callTypes: callTypes.get(table.id) ?? [],
    callSince: callSince.get(table.id) ?? null,
  });
  const counts = countByFilter(tables, extrasOf);
  const shown = tables.filter((table) => matchesFilter(table, extrasOf(table), filter));
  const waits: Partial<Record<TableFilter, number | null>> = {
    calls: minutesSince(oldestOf([...callSince.values()]), now),
    ready: minutesSince(oldestOf(awaiting.map((order) => order.preparation?.readyAt)), now),
  };
  const toggle = (value: TableFilter) => setFilter((current) => (current === value ? "all" : value));

  return (
    <section aria-labelledby="waiter-tables-title" className="flex flex-col gap-5">
      <h2 id="waiter-tables-title" className="sr-only">
        {t("title")}
      </h2>

      <fieldset aria-label={t("filterLabel")} className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {tiles.map(({ filter: value, icon, accent }) => {
            const count = counts[value];
            const wait = waits[value];
            let hint = " ";
            if (count === 0) hint = t("tiles.none");
            else if (wait != null) hint = t("tiles.oldest", { minutes: wait });
            return (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                onClick={() => toggle(value)}
                className="group flex flex-col gap-2 rounded-2xl border border-line bg-surface p-3.5 text-start transition-colors hover:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text aria-pressed:border-fg aria-pressed:shadow-[inset_0_0_0_1px_var(--fg)] motion-reduce:transition-none"
              >
                <span className="flex items-center gap-3">
                  <span
                    className={`grid size-11 shrink-0 place-items-center rounded-xl ${count > 0 ? accent : "w-tone-free"}`}
                  >
                    <LineIcon paths={icon} strokeWidth={2} className="size-5" />
                  </span>
                  <span className="w-display text-4xl leading-none font-extrabold">{count}</span>
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="text-[0.9375rem] font-bold">{t(`tiles.${value}`)}</span>
                  <span className="text-xs text-fg-muted">{hint}</span>
                </span>
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {chips.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
              className="flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface px-4 font-semibold hover:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text aria-pressed:border-fg aria-pressed:bg-fg aria-pressed:text-canvas"
            >
              {t(`filters.${value}`)}
              <span className="font-extrabold tabular-nums">{counts[value]}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <output className="sr-only">{t("found", { count: shown.length })}</output>
      {tables.length === 0 && <EmptyState text={t("none")} />}
      {tables.length > 0 && shown.length === 0 && (
        <EmptyState text={t("noneInFilter")}>
          <button
            type="button"
            onClick={() => setFilter("all")}
            className="min-h-11 rounded-[14px] border border-line px-3.5 font-medium hover:border-brand focus-visible:outline-2 focus-visible:outline-brand-text"
          >
            {t("showAll")}
          </button>
        </EmptyState>
      )}
      {shown.length > 0 && (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,11.5rem),1fr))] gap-3">
          {shown.map((table) => (
            <li key={table.id} className="grid">
              <TableCard table={table} extras={extrasOf(table)} now={now} onOpen={() => setOpenId(table.id)} />
            </li>
          ))}
        </ul>
      )}
      {openId !== null && <TableSheet tableId={openId} onClose={() => setOpenId(null)} />}
    </section>
  );
}

function Loading({ label }: Readonly<{ label: string }>) {
  return (
    <div className="flex flex-col gap-3">
      <output className="sr-only">{label}</output>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-[4.75rem] rounded-2xl" />
        ))}
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,11.5rem),1fr))] gap-3">
        {Array.from({ length: 8 }, (_, index) => (
          <Skeleton key={index} className="h-36 rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
