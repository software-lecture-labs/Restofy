"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { ActionButton } from "@/shared/components/ui/action-button";
import { EmptyState } from "@/shared/components/ui/empty-state";
import { Pagination } from "@/shared/components/ui/pagination";
import { SegmentedControl } from "@/shared/components/ui/segmented-control";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { listCalls } from "../api/waiter-api";
import { useNow } from "../hooks/use-now";
import { usePage } from "../hooks/use-page";
import { useTableTitle } from "../hooks/use-table-title";
import { intents } from "../hooks/use-waiter-actions";
import { useWaiterProblemText } from "../hooks/use-waiter-problem-text";
import { LATE_AFTER_MINUTES, minutesSince } from "../model/board";
import type { CallStatus, CallType, ServiceCall, TableSummary } from "../model/types";
import { LineIcon } from "@/shared/components/ui/line-icon";
import { icons } from "./icons";
import { StatusTag } from "./status-tag";
import { TableSelect } from "./table-select";
import { useWaiter } from "./waiter-context";

const HISTORY_SIZE = 20;
const callIcons = { WAITER: icons.bell, HELP: icons.help, BILL: icons.bill } as const;
const callTypes: readonly CallType[] = ["WAITER", "HELP", "BILL"];
type Tab = "waiting" | "history";
type Outcome = "all" | "RESOLVED" | "CANCELLED";
type Range = "today" | "week" | "all";

/** Calls that wait for a waiter, and those that are over. */
export function WaiterCallsScreen() {
  const t = useTranslations("waiter.calls");
  const [tab, setTab] = useState<Tab>("waiting");
  return (
    <section aria-labelledby="waiter-calls-title" className="flex flex-col gap-4">
      <h2 id="waiter-calls-title" className="sr-only">
        {t("title")}
      </h2>
      <SegmentedControl
        label={t("tabLabel")}
        value={tab}
        onChange={setTab}
        options={[
          { value: "waiting", label: t("tabs.waiting") },
          { value: "history", label: t("tabs.history") },
        ]}
        className="self-start"
      />
      {tab === "waiting" ? <WaitingCalls /> : <CallHistory />}
    </section>
  );
}

function useTableLookup(): (tableId: string) => TableSummary | undefined {
  const { board } = useWaiter();
  const tables = new Map((board.tables ?? []).map((table) => [table.id, table]));
  return (tableId) => tables.get(tableId);
}

function WaitingCalls() {
  const t = useTranslations("waiter.calls");
  const { board } = useWaiter();
  const tableOf = useTableLookup();
  const now = useNow();
  const calls = board.openCalls;
  if (calls === null) return board.problem ? null : <Skeleton className="h-32 rounded-2xl" />;
  if (calls.length === 0) return <EmptyState text={t("noneWaiting")} />;
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] gap-3">
      {calls.map((call) => (
        <li key={call.id} className="grid">
          <WaitingCall call={call} table={tableOf(call.tableId)} now={now} />
        </li>
      ))}
    </ul>
  );
}

function WaitingCall({ call, table, now }: Readonly<{ call: ServiceCall; table: TableSummary | undefined; now: number }>) {
  const t = useTranslations("waiter.calls");
  const titleOf = useTableTitle();
  const waited = minutesSince(call.createdAt, now) ?? 0;
  const claimedFor = minutesSince(call.claimedAt, now);
  const open = call.status === "OPEN";
  const late = open && waited >= LATE_AFTER_MINUTES;
  const minutes = open ? waited : (claimedFor ?? 0);

  return (
    <article
      aria-label={t("cardLabel", { table: table ? titleOf(table) : t("unknownTable"), type: t(`type.${call.type}`) })}
      className={`flex flex-col gap-3 rounded-2xl border p-3.5 ${open ? "w-card-call" : "border-line bg-surface"} ${late ? "w-pulse" : ""}`}
    >
      <div className="flex items-start gap-3">
        <span className={`grid size-12 shrink-0 place-items-center rounded-2xl ${open ? "w-tone-call" : "w-tone-free"}`}>
          <LineIcon paths={callIcons[call.type]} strokeWidth={2} className="size-6" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="w-display text-xl leading-tight font-extrabold">{table ? titleOf(table) : t("unknownTable")}</h3>
          <p className="text-sm font-semibold text-fg-muted">{t(`type.${call.type}`)}</p>
        </div>
        <div className="flex flex-col items-end">
          <span className={`w-display text-3xl leading-none font-extrabold ${late ? "text-danger" : ""}`}>
            {minutes}
            <span className="ms-0.5 text-sm font-bold">{t("minuteUnit")}</span>
          </span>
          <StatusTag tone={waitingTone(open, late)}>{open ? t("waitingState") : t("claimedState")}</StatusTag>
        </div>
      </div>
      {call.message && (
        <p className="relative rounded-2xl rounded-tl-sm bg-surface px-3.5 py-2.5 break-words shadow-[inset_0_0_0_1px_var(--line)]">
          {call.message}
        </p>
      )}
      {call.notification?.status === "DEAD" && <p className="text-sm text-fg-muted">{t("notificationDead")}</p>}
      <WaitingCallActions call={call} table={table} open={open} />
    </article>
  );
}

function waitingTone(open: boolean, late: boolean): "danger" | "call" | "info" {
  if (!open) return "info";
  return late ? "danger" : "call";
}

function WaitingCallActions({
  call,
  table,
  open,
}: Readonly<{ call: ServiceCall; table: TableSummary | undefined; open: boolean }>) {
  const t = useTranslations("waiter.calls");
  const { actions } = useWaiter();
  const claiming = actions.isBusy(intents.claim(call));
  const resolving = actions.isBusy(intents.resolve(call));
  return (
    <div className="flex gap-2 *:min-h-12 *:flex-1">
      {open && (
        <ActionButton
          look="primary"
          aria-disabled={claiming || undefined}
          onClick={claiming ? undefined : () => void actions.claim(call, table)}
          className="aria-disabled:opacity-60"
        >
          {claiming ? t("claiming") : t("claim")}
        </ActionButton>
      )}
      <ActionButton
        aria-disabled={resolving || undefined}
        onClick={resolving ? undefined : () => void actions.resolve(call, table)}
        className="aria-disabled:opacity-60"
      >
        {resolving ? t("resolving") : t("resolve")}
      </ActionButton>
    </div>
  );
}

function startOf(range: Range, now: Date): string | undefined {
  if (range === "all") return undefined;
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if (range === "week") start.setDate(start.getDate() - 6);
  return start.toISOString();
}

function CallHistory() {
  const t = useTranslations("waiter.calls");
  const textOf = useWaiterProblemText();
  const tableOf = useTableLookup();
  const [outcome, setOutcome] = useState<Outcome>("all");
  const [types, setTypes] = useState<readonly CallType[]>([]);
  const [range, setRange] = useState<Range>("today");
  const [tableId, setTableId] = useState("");
  const [pageIndex, setPageIndex] = useState(0);
  // The start of the day is fixed when the filter is chosen, so the list does not move under the person's eyes.
  const [from, setFrom] = useState(() => startOf("today", new Date()));

  const statuses: readonly CallStatus[] = outcome === "all" ? ["RESOLVED", "CANCELLED"] : [outcome];
  const query = {
    status: statuses,
    type: types.length > 0 ? types : undefined,
    tableId: tableId || undefined,
    createdFrom: from,
    sort: "CREATED_DESC" as const,
    page: pageIndex,
    size: HISTORY_SIZE,
  };
  const { page, problem, refresh } = usePage(() => listCalls(query), JSON.stringify(query));

  const choose = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setPageIndex(0);
  };
  const toggleType = (type: CallType) =>
    choose(setTypes)(types.includes(type) ? types.filter((one) => one !== type) : [...types, type]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <SegmentedControl
          label={t("history.outcome")}
          value={outcome}
          onChange={choose(setOutcome)}
          options={[
            { value: "all", label: t("history.outcomes.all") },
            { value: "RESOLVED", label: t("history.outcomes.RESOLVED") },
            { value: "CANCELLED", label: t("history.outcomes.CANCELLED") },
          ]}
        />
        <SegmentedControl
          label={t("history.range")}
          value={range}
          onChange={(value: Range) => {
            setRange(value);
            setFrom(startOf(value, new Date()));
            setPageIndex(0);
          }}
          options={[
            { value: "today", label: t("history.ranges.today") },
            { value: "week", label: t("history.ranges.week") },
            { value: "all", label: t("history.ranges.all") },
          ]}
        />
        <TableSelect value={tableId} onChange={choose(setTableId)} />
      </div>
      <fieldset aria-label={t("history.types")} className="m-0 flex min-w-0 flex-wrap gap-2 border-0 p-0">
        {callTypes.map((type) => (
          <button
            key={type}
            type="button"
            aria-pressed={types.includes(type)}
            onClick={() => toggleType(type)}
            className="min-h-11 rounded-full border border-line bg-surface px-4 font-semibold hover:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text aria-pressed:border-fg aria-pressed:bg-fg aria-pressed:text-canvas"
          >
            {t(`type.${type}`)}
          </button>
        ))}
      </fieldset>
      {problem && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger px-4 py-3">
          <p>{textOf(problem)}</p>
          <ActionButton onClick={() => void refresh()}>{t("retry")}</ActionButton>
        </div>
      )}
      {page === null && !problem && <Skeleton className="h-40 rounded-2xl" />}
      {page?.items.length === 0 && <EmptyState text={t("history.none")} />}
      {page !== null && page.items.length > 0 && (
        <>
          <ul className="flex flex-col gap-2">
            {page.items.map((call) => (
              <li key={call.id}>
                <PastCall call={call} table={tableOf(call.tableId)} />
              </li>
            ))}
          </ul>
          {page.totalPages > 1 && (
            <Pagination
              page={page.page}
              pages={page.totalPages}
              summary={t("history.summary", { count: page.totalElements })}
              onChange={setPageIndex}
            />
          )}
        </>
      )}
    </div>
  );
}

function PastCall({ call, table }: Readonly<{ call: ServiceCall; table: TableSummary | undefined }>) {
  const t = useTranslations("waiter.calls");
  const format = useFormatter();
  const titleOf = useTableTitle();
  const time = (instant: string | null) =>
    instant ? format.dateTime(new Date(instant), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
  const cancelled = call.status === "CANCELLED";
  const endedAt = cancelled ? call.cancelledAt : call.resolvedAt;
  const took = endedAt ? Math.max(0, Math.round((Date.parse(endedAt) - Date.parse(call.createdAt)) / 60_000)) : null;

  return (
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1.5 rounded-2xl border border-line bg-surface px-4 py-3">
      <div className="min-w-0 flex-1 basis-60">
        <p className="font-semibold">
          {table ? titleOf(table) : t("unknownTable")} · {t(`type.${call.type}`)}
        </p>
        {call.message && <p className="break-words text-fg-muted">“{call.message}”</p>}
        <p className="text-sm text-fg-muted">
          {t("history.created", { time: time(call.createdAt) })}
          {call.claimedAt && ` · ${t("history.claimed", { time: time(call.claimedAt) })}`}
        </p>
      </div>
      <div className="flex flex-col items-end gap-1 text-sm">
        <StatusTag tone={cancelled ? "danger" : "free"}>
          {cancelled ? t("history.cancelledByClosure") : t("history.resolved")}
        </StatusTag>
        <span className="text-fg-muted">
          {time(endedAt)}
          {took !== null && ` · ${t("history.took", { minutes: took })}`}
        </span>
        {call.notification?.status === "DEAD" && <span className="text-fg-muted">{t("notificationDead")}</span>}
      </div>
    </div>
  );
}
