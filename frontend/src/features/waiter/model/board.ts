import type { CallType, Order, ServiceCall, TableSummary } from "./types";

/** What a table needs first, most urgent first. Only one is shown on its card. */
export type TableState =
  | "disabled"
  | "pending"
  | "bill"
  | "call"
  | "ready"
  | "cleaning"
  | "closing"
  | "occupied"
  | "free";

export type TableFilter = "all" | "occupied" | "calls" | "ready" | "cleaning" | "free";
export const tableFilters: readonly TableFilter[] = ["all", "occupied", "calls", "ready", "cleaning", "free"];

/** Orders that Kitchen has finished and nobody has served yet, per table. */
export type ReadyInfo = Readonly<{ count: number; oldestReadyAt: string | null }>;

/** What the board knows about one table beyond its summary. */
export type TableExtras = Readonly<{
  ready: ReadyInfo | undefined;
  callTypes: readonly CallType[];
  /** When the oldest call nobody has taken yet came in. */
  callSince?: string | null;
}>;

export function readyByTable(orders: readonly Order[]): ReadonlyMap<string, ReadyInfo> {
  const result = new Map<string, ReadyInfo>();
  for (const order of orders) {
    if (!order.session.current) continue;
    const readyAt = order.preparation?.readyAt ?? null;
    const known = result.get(order.table.id);
    const oldest =
      known?.oldestReadyAt && (!readyAt || known.oldestReadyAt < readyAt) ? known.oldestReadyAt : readyAt;
    result.set(order.table.id, { count: (known?.count ?? 0) + 1, oldestReadyAt: oldest });
  }
  return result;
}

/** The types of the unresolved calls of each table's live session; calls of an earlier session do not count. */
export function callTypesByTable(
  calls: readonly ServiceCall[],
  tables: readonly TableSummary[],
): ReadonlyMap<string, readonly CallType[]> {
  const liveSession = new Map(tables.map(({ id, session }) => [id, session?.id]));
  const result = new Map<string, CallType[]>();
  for (const call of calls) {
    if (call.status !== "OPEN" && call.status !== "CLAIMED") continue;
    if (liveSession.get(call.tableId) !== call.tableSessionId) continue;
    const types = result.get(call.tableId) ?? [];
    if (!types.includes(call.type)) types.push(call.type);
    result.set(call.tableId, types);
  }
  return result;
}

/** When the oldest call nobody has taken yet came in, per table; calls of an earlier session do not count. */
export function oldestOpenCallByTable(
  calls: readonly ServiceCall[],
  tables: readonly TableSummary[],
): ReadonlyMap<string, string> {
  const liveSession = new Map(tables.map(({ id, session }) => [id, session?.id]));
  const result = new Map<string, string>();
  for (const call of calls) {
    if (call.status !== "OPEN" || liveSession.get(call.tableId) !== call.tableSessionId) continue;
    const known = result.get(call.tableId);
    if (!known || call.createdAt < known) result.set(call.tableId, call.createdAt);
  }
  return result;
}

/** The instant that has waited longest of a list, or null when there is none. */
export function oldestOf(instants: readonly (string | null | undefined)[]): string | null {
  let oldest: string | null = null;
  for (const instant of instants) if (instant && (!oldest || instant < oldest)) oldest = instant;
  return oldest;
}

export function tableStateOf(table: TableSummary, extras?: TableExtras): TableState {
  if (!table.active || table.operationalStatus === "DISABLED") return "disabled";
  if (table.pendingCommand) return "pending";
  if (table.billRequested) return "bill";
  if (table.openCallCount > 0) return "call";
  if ((extras?.ready?.count ?? 0) > 0) return "ready";
  if (table.operationalStatus === "CLEANING") return "cleaning";
  if (table.session?.status === "CLOSING") return "closing";
  if (table.operationalStatus === "OCCUPIED" || table.session) return "occupied";
  return "free";
}

export function matchesFilter(table: TableSummary, extras: TableExtras | undefined, filter: TableFilter): boolean {
  switch (filter) {
    case "all":
      return true;
    case "occupied":
      return table.operationalStatus === "OCCUPIED";
    case "calls":
      return table.openCallCount > 0 || table.billRequested;
    case "ready":
      return (extras?.ready?.count ?? 0) > 0;
    case "cleaning":
      return table.operationalStatus === "CLEANING";
    case "free":
      return table.readyForNewCustomer;
  }
}

export function countByFilter(
  tables: readonly TableSummary[],
  extrasOf: (table: TableSummary) => TableExtras | undefined,
): Readonly<Record<TableFilter, number>> {
  const counts = Object.fromEntries(tableFilters.map((filter) => [filter, 0])) as Record<TableFilter, number>;
  for (const table of tables) {
    for (const filter of tableFilters) if (matchesFilter(table, extrasOf(table), filter)) counts[filter] += 1;
  }
  return counts;
}

/** Whole minutes from an instant to now; never negative, so a clock running a little behind shows 0. */
export function minutesSince(instant: string | null | undefined, now: number): number | null {
  if (!instant) return null;
  const at = Date.parse(instant);
  if (Number.isNaN(at)) return null;
  return Math.max(0, Math.floor((now - at) / 60_000));
}

/** A call or order that has waited this long is shown as late. */
export const LATE_AFTER_MINUTES = 5;
