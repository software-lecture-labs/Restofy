import { withStaffSession } from "@/features/auth";
import { apiRequest } from "@/shared/lib/api";
import type {
  CallStatus,
  CallType,
  Order,
  OrderView,
  Page,
  ServeCommand,
  ServiceCall,
  SessionScope,
  TableCommand,
  TableDetail,
  TableStatus,
  TableSummary,
} from "../model/types";

/**
 * Every staff endpoint of the Waiter service. The restaurant and the person come from the session cookie, never from
 * here: the service refuses unknown parameters such as restaurantId. Commands carry an Idempotency-Key the caller keeps
 * until the answer is certain, so sending one again can never do the work twice.
 */
const BASE = "/api/v1/waiters";

/** The largest page the API serves. */
export const MAX_PAGE_SIZE = 100;
/** The service refuses more than 500 tables per restaurant anyway; this only stops a runaway loop. */
const MAX_PAGES = 10;

type Query = Record<string, string | number | boolean | readonly string[] | undefined>;

function withQuery(path: string, query: Query): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value === undefined) continue;
    for (const one of Array.isArray(value) ? value : [value]) params.append(name, String(one));
  }
  const text = params.toString();
  return text ? `${path}?${text}` : path;
}

const id = (value: string) => encodeURIComponent(value);
const read = <T>(path: string) => withStaffSession(() => apiRequest<T>(path));
const command = <T>(path: string, key: string, body: unknown) =>
  withStaffSession(() => apiRequest<T>(path, { method: "POST", body, headers: { "Idempotency-Key": key } }));

/** Reads page after page until all are in; an item that moved to the next page meanwhile is kept once. */
async function readAll<T extends { id: string }>(pathOf: (page: number) => string): Promise<T[]> {
  const found = new Map<string, T>();
  let page = 0;
  let answer: Page<T>;
  do {
    answer = await read<Page<T>>(pathOf(page));
    for (const item of answer.items) found.set(item.id, item);
    page += 1;
  } while (page < answer.totalPages && page < MAX_PAGES);
  return [...found.values()];
}

// Tables

export type TableQuery = Readonly<{
  status?: TableStatus;
  hasActiveOrder?: boolean;
  hasOpenCall?: boolean;
  billRequested?: boolean;
  page?: number;
  size?: number;
}>;

export function listTables(query: TableQuery = {}): Promise<Page<TableSummary>> {
  return read(withQuery(`${BASE}/tables`, query));
}

/** Every table of the restaurant, in the service's natural order of table numbers. */
export function listAllTables(): Promise<TableSummary[]> {
  return readAll<TableSummary>((page) => withQuery(`${BASE}/tables`, { page, size: MAX_PAGE_SIZE }));
}

export function readTable(tableId: string): Promise<TableDetail> {
  return read(`${BASE}/tables/${id(tableId)}`);
}

/** The orders of the table's live session; empty when nobody sits there. */
export function listTableOrders(
  tableId: string,
  query: Readonly<{ view?: OrderView; page?: number; size?: number }> = {},
): Promise<Page<Order>> {
  return read(withQuery(`${BASE}/tables/${id(tableId)}/orders`, query));
}

/** Ends the main session and every guest session of the table; QR decides whether that is allowed now. */
export function closeTable(
  tableId: string,
  tableSessionId: string,
  body: Readonly<{ expectedVersion: number; reason?: string }>,
  key: string,
): Promise<TableCommand> {
  return command(`${BASE}/tables/${id(tableId)}/sessions/${id(tableSessionId)}/close`, key, body);
}

/** Makes a closed table available for the next guests. */
export function markTableCleaned(tableId: string, expectedVersion: number, key: string): Promise<TableCommand> {
  return command(`${BASE}/tables/${id(tableId)}/cleaned`, key, { expectedVersion });
}

/** Asks QR what became of a close or clean command whose answer got lost. */
export function readTableCommand(tableId: string, commandId: string): Promise<TableCommand> {
  return read(`${BASE}/tables/${id(tableId)}/commands/${id(commandId)}`);
}

// Orders

export type OrderQuery = Readonly<{
  view?: OrderView;
  tableId?: string;
  sessionScope?: SessionScope;
  page?: number;
  size?: number;
}>;

export function listOrders(query: OrderQuery = {}): Promise<Page<Order>> {
  return read(withQuery(`${BASE}/orders`, query));
}

/** Ready orders nobody has served yet, the one that has waited longest first. */
export function listAwaitingDelivery(): Promise<Order[]> {
  return readAll<Order>((page) =>
    withQuery(`${BASE}/orders`, { view: "AWAITING_DELIVERY", page, size: MAX_PAGE_SIZE }),
  );
}

/** One order with its cancellations; an order of an earlier session can be read too. */
export function readOrder(orderId: string): Promise<Order> {
  return read(`${BASE}/orders/${id(orderId)}`);
}

/** Order decides, all at once, whether the order is ready, not cancelled, not yet served and still as the waiter saw it. */
export function serveOrder(
  orderId: string,
  body: Readonly<{ tableSessionId: string; expectedVersion: number }>,
  key: string,
): Promise<ServeCommand> {
  return command(`${BASE}/orders/${id(orderId)}/served`, key, body);
}

export function readServeCommand(orderId: string, commandId: string): Promise<ServeCommand> {
  return read(`${BASE}/orders/${id(orderId)}/served-commands/${id(commandId)}`);
}

// Calls

export type CallQuery = Readonly<{
  type?: readonly CallType[];
  status?: readonly CallStatus[];
  tableId?: string;
  tableSessionId?: string;
  createdFrom?: string;
  createdTo?: string;
  sort?: "CREATED_ASC" | "CREATED_DESC";
  page?: number;
  size?: number;
}>;

export function listCalls(query: CallQuery = {}): Promise<Page<ServiceCall>> {
  return read(withQuery(`${BASE}/calls`, query));
}

/** Every call still waiting for a waiter, the one that has waited longest first. */
export function listOpenCalls(): Promise<ServiceCall[]> {
  return readAll<ServiceCall>((page) =>
    withQuery(`${BASE}/calls`, { status: ["OPEN", "CLAIMED"], sort: "CREATED_ASC", page, size: MAX_PAGE_SIZE }),
  );
}

export function readCall(callId: string): Promise<ServiceCall> {
  return read(`${BASE}/calls/${id(callId)}`);
}

/** Takes a call over; optional, any waiter of the restaurant may resolve it. */
export function claimCall(callId: string, expectedVersion: number, key: string): Promise<ServiceCall> {
  return command(`${BASE}/calls/${id(callId)}/claim`, key, { expectedVersion });
}

export function resolveCall(callId: string, expectedVersion: number, key: string): Promise<ServiceCall> {
  return command(`${BASE}/calls/${id(callId)}/resolve`, key, { expectedVersion });
}
