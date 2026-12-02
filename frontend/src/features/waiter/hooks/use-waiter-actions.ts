import { useTranslations } from "next-intl";
import { useCallback, useRef, useState } from "react";
import * as api from "../api/waiter-api";
import { KeyRing } from "../model/keys";
import { isUncertain, waiterProblemOf, type WaiterProblem } from "../model/problems";
import type { Order, ServeCommand, ServiceCall, ServiceRequest, TableCommand, TableSummary } from "../model/types";
import { useTableTitle } from "./use-table-title";
import { useWaiterProblemText } from "./use-waiter-problem-text";

export type Outcome<T> =
  | Readonly<{ ok: true; value: T }>
  | Readonly<{ ok: false; problem: WaiterProblem; uncertain: boolean }>;

type Notify = (text: string, kind?: "done" | "problem") => void;

type CallLike = Pick<ServiceCall | ServiceRequest, "id" | "version">;
type TableRef = Pick<TableSummary, "id" | "tableNumber" | "displayName">;

export type WaiterActions = Readonly<{
  /** Whether a command of this intent is on its way, so its button can wait. */
  isBusy: (intent: string) => boolean;
  claim: (call: CallLike, table: TableRef | undefined) => Promise<Outcome<ServiceCall>>;
  resolve: (call: CallLike, table: TableRef | undefined) => Promise<Outcome<ServiceCall>>;
  serve: (order: Order) => Promise<Outcome<ServeCommand>>;
  checkServe: (order: Order, commandId: string) => Promise<Outcome<ServeCommand>>;
  close: (table: TableSummary, reason: string) => Promise<Outcome<TableCommand>>;
  clean: (table: TableSummary) => Promise<Outcome<TableCommand>>;
  checkTableCommand: (table: TableRef, commandId: string) => Promise<Outcome<TableCommand>>;
}>;

export const intents = {
  claim: (call: CallLike) => `claim:${call.id}:${call.version}`,
  resolve: (call: CallLike) => `resolve:${call.id}:${call.version}`,
  serve: (order: Pick<Order, "id" | "version">) => `serve:${order.id}:${order.version}`,
  checkServe: (orderId: string) => `check-serve:${orderId}`,
  close: (table: TableSummary, reason = "") => `close:${table.id}:${table.session?.id}:${table.session?.version}:${reason}`,
  clean: (table: Pick<TableSummary, "id" | "version">) => `clean:${table.id}:${table.version}`,
  checkTable: (tableId: string) => `check-table:${tableId}`,
};

/**
 * The commands a waiter gives. None of them decides anything here: Order, QR and Waiter check everything at the moment
 * of the command and the screen shows what they answered. After each one the board is read again.
 */
export function useWaiterActions({ refresh, notify }: Readonly<{ refresh: () => unknown; notify: Notify }>): WaiterActions {
  const t = useTranslations("waiter.actions");
  const titleOf = useTableTitle();
  const textOf = useWaiterProblemText();
  const ring = useRef(new KeyRing());
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());

  const mark = useCallback((intent: string, on: boolean) => {
    setBusy((before) => {
      const next = new Set(before);
      if (on) next.add(intent);
      else next.delete(intent);
      return next;
    });
  }, []);

  /**
   * Sends one command under the key of its intent and keeps the key only while the result is uncertain. A read (not
   * keyed) is never uncertain; a quiet one leaves explaining a failure to its own window.
   */
  const run = useCallback(
    async <T>(
      intent: string,
      send: (key: string) => Promise<T>,
      { keyed = true, quiet = false }: Readonly<{ keyed?: boolean; quiet?: boolean }> = {},
    ): Promise<Outcome<T>> => {
      mark(intent, true);
      try {
        const value = await send(keyed ? ring.current.keyFor(intent) : "");
        ring.current.settle(intent);
        return { ok: true, value };
      } catch (error) {
        const problem = waiterProblemOf(error);
        const uncertain = keyed && isUncertain(problem);
        if (!uncertain) ring.current.settle(intent);
        if (!quiet) notify(uncertain ? `${textOf(problem)} ${t("uncertainHint")}` : textOf(problem), "problem");
        return { ok: false, problem, uncertain };
      } finally {
        mark(intent, false);
        void refresh();
      }
    },
    [mark, notify, refresh, t, textOf],
  );

  const place = useCallback(
    (table: TableRef | undefined) => (table ? titleOf(table) : t("unknownTable")),
    [titleOf, t],
  );

  const claim = useCallback<WaiterActions["claim"]>(
    async (call, table) => {
      const outcome = await run(intents.claim(call), (key) => api.claimCall(call.id, call.version, key));
      if (outcome.ok) notify(t("claimed", { table: place(table) }));
      return outcome;
    },
    [run, notify, place, t],
  );

  const resolve = useCallback<WaiterActions["resolve"]>(
    async (call, table) => {
      const outcome = await run(intents.resolve(call), (key) => api.resolveCall(call.id, call.version, key));
      if (outcome.ok) notify(t("resolved", { table: place(table) }));
      return outcome;
    },
    [run, notify, place, t],
  );

  const reportServe = useCallback(
    (order: Pick<Order, "orderNumber">, command: ServeCommand) => {
      const number = order.orderNumber;
      if (command.status === "CONFIRMED") notify(t("served", { number }));
      else if (command.status === "REJECTED") {
        notify(textOf({ kind: "conflict", status: 409, code: command.rejectionCode ?? undefined }), "problem");
      } else notify(t("serveUnknown", { number }), "problem");
    },
    [notify, t, textOf],
  );

  const serve = useCallback<WaiterActions["serve"]>(
    async (order) => {
      const version = order.version;
      if (version === null) {
        const problem: WaiterProblem = { kind: "conflict", status: 409, code: "ORDER_VERSION_CONFLICT" };
        notify(textOf(problem), "problem");
        return { ok: false, problem, uncertain: false };
      }
      const outcome = await run(intents.serve(order), (key) =>
        api.serveOrder(order.id, { tableSessionId: order.session.id, expectedVersion: version }, key),
      );
      if (outcome.ok) reportServe(order, outcome.value);
      return outcome;
    },
    [run, notify, reportServe, textOf],
  );

  const checkServe = useCallback<WaiterActions["checkServe"]>(
    async (order, commandId) => {
      const outcome = await run(
        intents.checkServe(order.id),
        () => api.readServeCommand(order.id, commandId),
        { keyed: false },
      );
      if (!outcome.ok) return outcome;
      if (outcome.value.reconciliation === "NOT_RECORDED") notify(t("serveNotRecorded"), "problem");
      else reportServe(order, outcome.value);
      return outcome;
    },
    [run, notify, reportServe, t],
  );

  const reportTable = useCallback(
    (table: TableRef, command: TableCommand) => {
      const name = titleOf(table);
      if (command.status === "COMPLETED" && command.type === "CLOSE") {
        notify(t("closed", { table: name, guests: command.closure?.endedGuestSessions ?? 0 }));
        if (command.closure?.reconciliationRequired) notify(t("reconciliation", { table: name }), "problem");
      } else if (command.status === "COMPLETED") {
        notify(t(command.cleaning?.readyForNewCustomer === false ? "cleanedInUse" : "cleaned", { table: name }));
      } else if (command.status === "IN_PROGRESS") notify(t("closing", { table: name }), "problem");
      else if (command.status === "REJECTED") {
        notify(textOf({ kind: "conflict", status: 409, code: command.rejectionCode ?? undefined }), "problem");
      } else if (command.reconciliation === "NOT_RECORDED") notify(t("tableNotRecorded"), "problem");
      else notify(t("tableUnknown", { table: name }), "problem");
    },
    [notify, t, textOf, titleOf],
  );

  const close = useCallback<WaiterActions["close"]>(
    async (table, reason) => {
      const session = table.session;
      if (!session) {
        const problem: WaiterProblem = { kind: "conflict", status: 409, code: "SESSION_NOT_OPEN" };
        notify(textOf(problem), "problem");
        return { ok: false, problem, uncertain: false };
      }
      const text = reason.trim();
      const body = text ? { expectedVersion: session.version, reason: text } : { expectedVersion: session.version };
      // The closing window shows a refusal itself, with QR's reasons.
      const outcome = await run(intents.close(table, text), (key) => api.closeTable(table.id, session.id, body, key), {
        quiet: true,
      });
      if (outcome.ok) reportTable(table, outcome.value);
      return outcome;
    },
    [run, notify, reportTable, textOf],
  );

  const clean = useCallback<WaiterActions["clean"]>(
    async (table) => {
      const outcome = await run(intents.clean(table), (key) => api.markTableCleaned(table.id, table.version, key));
      if (outcome.ok) reportTable(table, outcome.value);
      return outcome;
    },
    [run, reportTable],
  );

  const checkTableCommand = useCallback<WaiterActions["checkTableCommand"]>(
    async (table, commandId) => {
      const outcome = await run(intents.checkTable(table.id), () => api.readTableCommand(table.id, commandId), {
        keyed: false,
      });
      if (outcome.ok) reportTable(table, outcome.value);
      return outcome;
    },
    [run, reportTable],
  );

  const isBusy = useCallback((intent: string) => busy.has(intent), [busy]);

  return { isBusy, claim, resolve, serve, checkServe, close, clean, checkTableCommand };
}
