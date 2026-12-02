"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { ActionButton } from "@/shared/components/ui/action-button";
import { EmptyState } from "@/shared/components/ui/empty-state";
import { IconButton } from "@/shared/components/ui/icon-button";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { Toast } from "@/shared/components/ui/toast";
import { useNow } from "../hooks/use-now";
import { useTableDetail } from "../hooks/use-table-detail";
import { useTableTitle } from "../hooks/use-table-title";
import { intents } from "../hooks/use-waiter-actions";
import { useWaiterProblemText } from "../hooks/use-waiter-problem-text";
import { callTypesByTable, minutesSince, readyByTable, tableStateOf } from "../model/board";
import type { Order, ServiceRequest, TableSummary } from "../model/types";
import { ArrivalAlerts } from "./arrival-alerts";
import { CloseTableDialog } from "./close-table-dialog";
import { OrderCard } from "./order-card";
import { OrderDetailDialog } from "./order-detail-dialog";
import { StatusTag } from "./status-tag";
import { stateTones } from "./table-card";
import { useWaiter } from "./waiter-context";

const CLOSE_ICON = ["M6 6l12 12", "M18 6 6 18"];

/**
 * One table in a window in the middle of the screen, with the table actions at its foot. It is a modal window, so the
 * focus stays inside and returns afterwards; its content scrolls while the head and the actions stay in place.
 */
export function TableSheet({ tableId, onClose }: Readonly<{ tableId: string; onClose: () => void }>) {
  const t = useTranslations("waiter.sheet");
  const tState = useTranslations("waiter.tables.state");
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const { detail, orders, totalOrders, problem, refresh } = useTableDetail(tableId);
  const { board, message, hostMessages } = useWaiter();
  const titleOf = useTableTitle();
  const textOf = useWaiterProblemText();
  const now = useNow();
  const [asked, setAsked] = useState<{ work: "close" } | { work: "order"; order: Order } | null>(null);

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (typeof element.showModal === "function") element.showModal();
    else element.open = true;
    return () => element.close?.();
  }, []);
  useEffect(() => {
    hostMessages(true);
    return () => hostMessages(false);
  }, [hostMessages]);

  const table = detail?.table ?? board.tables?.find(({ id }) => id === tableId) ?? null;
  const extras = table && {
    ready: readyByTable(board.awaitingDelivery ?? []).get(table.id),
    callTypes: callTypesByTable(board.openCalls ?? [], [table]).get(table.id) ?? [],
  };
  const state = table && extras ? tableStateOf(table, extras) : null;

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!asked) onClose();
      }}
      onKeyDown={(event) => {
        // A window opened from this one handles its own Escape.
        if (event.key !== "Escape" || (event.target as Element).closest("dialog") !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
      onPointerDown={({ target, currentTarget }) => {
        if (target === currentTarget) onClose();
      }}
      className="w-pop m-auto flex max-h-[min(92dvh,56rem)] w-[min(52rem,calc(100vw-24px))] max-w-none flex-col overflow-hidden rounded-3xl border border-line bg-surface p-0 text-fg shadow-panel backdrop:bg-[rgb(14_11_9/0.55)]"
    >
      <header className="flex items-center gap-2 border-b border-line px-4 py-3 sm:px-5">
        <IconButton icon={CLOSE_ICON} label={t("close")} onClick={onClose} />
        <h2 id={titleId} className="w-display min-w-0 flex-1 truncate text-3xl font-extrabold">
          {table ? titleOf(table) : t("loading")}
        </h2>
        {state && <StatusTag tone={stateTones[state]}>{tState(state)}</StatusTag>}
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4 sm:p-5">
        {problem && (
          <p role="alert" className="rounded-2xl border border-danger px-4 py-3">
            {textOf(problem)}
          </p>
        )}
        {!table ? (
          !problem && <SheetSkeleton label={t("loading")} />
        ) : (
          <>
            <Facts table={table} now={now} />
            <PendingCommandNotice table={table} afterCheck={refresh} />
            <CallsSection detail={detail} table={table} now={now} afterAction={refresh} />
            <OrdersSection
              orders={orders}
              total={totalOrders}
              table={table}
              now={now}
              onDetail={(order) => setAsked({ work: "order", order })}
              afterAction={refresh}
            />
          </>
        )}
      </div>

      {table && <TableActions table={table} onClose={() => setAsked({ work: "close" })} afterAction={refresh} />}

      {asked?.work === "close" && table && (
        <CloseTableDialog
          table={table}
          onClose={() => {
            setAsked(null);
            void refresh();
          }}
        />
      )}
      <Toast message={message} />
      <ArrivalAlerts />
      {asked?.work === "order" && (
        <OrderDetailDialog
          orderId={asked.order.id}
          onClose={() => {
            setAsked(null);
            void refresh();
          }}
        />
      )}
    </dialog>
  );
}

type Detail = ReturnType<typeof useTableDetail>;

function CallsSection({
  detail,
  table,
  now,
  afterAction,
}: Readonly<{
  detail: Detail["detail"];
  table: ComponentProps<typeof OpenCall>["table"];
  now: number;
  afterAction: () => void | Promise<void>;
}>) {
  const t = useTranslations("waiter.sheet");
  const calls = detail?.openServiceRequests;
  return (
    <Section title={t("calls", { count: calls?.length ?? 0 })}>
      {calls === undefined && <Skeleton className="h-16 rounded-2xl" />}
      {calls?.length === 0 && <p className="text-fg-muted">{t("noCalls")}</p>}
      {calls !== undefined && calls.length > 0 && (
        <ul className="grid gap-2 md:grid-cols-2">
          {calls.map((call) => (
            <li key={call.id}>
              <OpenCall call={call} table={table} now={now} afterAction={afterAction} />
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function OrdersSection({
  orders,
  total,
  table,
  now,
  onDetail,
  afterAction,
}: Readonly<{
  orders: Detail["orders"];
  total: number;
  table: ComponentProps<typeof OpenCall>["table"];
  now: number;
  onDetail: (order: Order) => void;
  afterAction: () => void | Promise<void>;
}>) {
  const t = useTranslations("waiter.sheet");
  return (
    <Section title={t("orders", { count: total })}>
      {orders === null && <Skeleton className="h-28 rounded-2xl" />}
      {orders?.length === 0 && <EmptyState text={table.session ? t("noOrders") : t("noSession")} />}
      {orders !== null && orders.length > 0 && (
        <ul className="grid gap-2.5 md:grid-cols-2">
          {orders.map((order) => (
            <li key={order.id}>
              <OrderCard order={order} now={now} onDetail={() => onDetail(order)} afterAction={afterAction} />
            </li>
          ))}
        </ul>
      )}
      {orders !== null && total > orders.length && (
        <p className="text-sm text-fg-muted">{t("moreOrders", { count: total - orders.length })}</p>
      )}
    </Section>
  );
}

function Section({ title, children }: Readonly<{ title: string; children: ReactNode }>) {
  return (
    <section className="flex flex-col gap-2.5">
      <h3 className="text-xs font-bold tracking-[0.06em] text-fg-muted uppercase">{title}</h3>
      {children}
    </section>
  );
}

function Facts({ table, now }: Readonly<{ table: TableSummary; now: number }>) {
  const t = useTranslations("waiter.sheet.facts");
  const format = useFormatter();
  const session = table.session;
  const stayed = minutesSince(session?.openedAt, now);
  const lastActivity = session?.lastActivityAt
    ? format.dateTime(new Date(session.lastActivityAt), { hour: "2-digit", minute: "2-digit" })
    : null;
  const facts: [string, string][] = [
    [t("session"), session ? t(`sessionStatus.${session.status}`) : t("noSession")],
    ...(stayed !== null ? [[t("stayed"), t("minutes", { minutes: stayed })] as [string, string]] : []),
    ...(table.capacity !== null ? [[t("capacity"), String(table.capacity)] as [string, string]] : []),
    ...(session?.scanCount != null ? [[t("scans"), String(session.scanCount)] as [string, string]] : []),
    ...(lastActivity ? [[t("lastActivity"), lastActivity] as [string, string]] : []),
  ];
  return (
    <div className="flex flex-col gap-1.5">
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5">
        {facts.map(([label, value]) => (
          <div key={label} className="flex flex-col rounded-2xl border border-line bg-canvas/40 px-3 py-2">
            <dt className="text-xs text-fg-muted">{label}</dt>
            <dd className="w-display text-xl font-extrabold">{value}</dd>
          </div>
        ))}
      </dl>
      {session?.scanCount != null && <p className="text-xs text-fg-muted">{t("scansHint")}</p>}
    </div>
  );
}

/** A close or clean command whose result QR has not given yet. Asking only reads; nothing is sent again. */
function PendingCommandNotice({ table, afterCheck }: Readonly<{ table: TableSummary; afterCheck: () => unknown }>) {
  const t = useTranslations("waiter.sheet.pending");
  const { actions } = useWaiter();
  const command = table.pendingCommand;
  if (!command) return null;
  const busy = actions.isBusy(intents.checkTable(table.id));
  const check = async () => {
    await actions.checkTableCommand(table, command.commandId);
    void afterCheck();
  };
  return (
    <output className="flex flex-col gap-2.5 rounded-2xl border border-dashed border-line p-3.5">
      <p>{t(`${command.type}.${command.status === "IN_PROGRESS" ? "inProgress" : "unknown"}`)}</p>
      <ActionButton aria-disabled={busy || undefined} onClick={busy ? undefined : () => void check()} className="self-start">
        {busy ? t("checking") : t("check")}
      </ActionButton>
    </output>
  );
}

function OpenCall({
  call,
  table,
  now,
  afterAction,
}: Readonly<{ call: ServiceRequest; table: TableSummary; now: number; afterAction: () => unknown }>) {
  const t = useTranslations("waiter.calls");
  const { actions } = useWaiter();
  const waited = minutesSince(call.createdAt, now) ?? 0;
  const claiming = actions.isBusy(intents.claim(call));
  const resolving = actions.isBusy(intents.resolve(call));
  const after = async (work: Promise<unknown>) => {
    await work;
    void afterAction();
  };
  return (
    <div className={`flex flex-col gap-2.5 rounded-2xl border p-3.5 ${call.status === "OPEN" ? "w-card-call" : "border-line"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold">{t(`type.${call.type}`)}</span>
        <StatusTag tone={call.status === "OPEN" ? "call" : "info"}>
          {call.status === "OPEN" ? t("waitingFor", { minutes: waited }) : t("claimedState")}
        </StatusTag>
      </div>
      {call.message && <p className="break-words">“{call.message}”</p>}
      <div className="flex gap-2 *:flex-1">
        {call.status === "OPEN" && (
          <ActionButton
            look="primary"
            aria-disabled={claiming || undefined}
            onClick={claiming ? undefined : () => void after(actions.claim(call, table))}
          >
            {claiming ? t("claiming") : t("claim")}
          </ActionButton>
        )}
        <ActionButton
          aria-disabled={resolving || undefined}
          onClick={resolving ? undefined : () => void after(actions.resolve(call, table))}
        >
          {resolving ? t("resolving") : t("resolve")}
        </ActionButton>
      </div>
    </div>
  );
}

/** What can be done with the table as a whole; QR decides whether it is allowed. */
function TableActions({
  table,
  onClose,
  afterAction,
}: Readonly<{ table: TableSummary; onClose: () => void; afterAction: () => unknown }>) {
  const t = useTranslations("waiter.sheet.actions");
  const { actions } = useWaiter();
  const pending = table.pendingCommand !== null;
  const canClose = table.session?.status === "OPEN" && !pending;
  const canClean = table.operationalStatus === "CLEANING" && !table.session && !pending;
  const cleaning = actions.isBusy(intents.clean(table));
  if (!canClose && !canClean) {
    let note = t("nothing");
    if (pending) note = t("waitForCommand");
    else if (table.session?.status === "CLOSING") note = t("closingNow");
    return (
      <footer className="border-t border-line px-4 py-3 text-sm text-fg-muted sm:px-5">{note}</footer>
    );
  }
  return (
    <footer className="flex flex-col-reverse gap-2 border-t border-line px-4 py-3 sm:flex-row sm:justify-end sm:px-5">
      {canClean && (
        <ActionButton
          look="primary"
          aria-disabled={cleaning || undefined}
          onClick={
            cleaning
              ? undefined
              : async () => {
                  await actions.clean(table);
                  void afterAction();
                }
          }
          className="min-h-13 text-base aria-disabled:opacity-60 sm:min-w-48"
        >
          {cleaning ? t("cleaning") : t("cleaned")}
        </ActionButton>
      )}
      {canClose && (
        <ActionButton onClick={onClose} className="min-h-13 border-2 border-fg text-base font-bold sm:min-w-48">
          {t("closeTable")}
        </ActionButton>
      )}
    </footer>
  );
}

function SheetSkeleton({ label }: Readonly<{ label: string }>) {
  return (
    <div className="flex flex-col gap-3">
      <output className="sr-only">{label}</output>
      <Skeleton className="h-20 rounded-2xl" />
      <Skeleton className="h-28 rounded-2xl" />
      <Skeleton className="h-28 rounded-2xl" />
    </div>
  );
}
