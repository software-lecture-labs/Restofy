import type { CallType, Order, ServiceCall } from "./types";

/** Something that came in since the panel was opened and wants a waiter: a new call or an order that became ready. */
export type Arrival =
  | Readonly<{ key: string; kind: "call"; tableId: string; callType: CallType; at: number }>
  | Readonly<{ key: string; kind: "ready"; tableId: string; orderNumber: string; at: number }>;

/**
 * What the panel has already seen, per kind. Null until the first answer of that kind: everything in the first answer
 * was there before the panel opened and is not announced.
 */
export type Seen = Readonly<{ calls: ReadonlySet<string> | null; ready: ReadonlySet<string> | null }>;

export const nothingSeen: Seen = { calls: null, ready: null };

/** At most this many cards are shown; older ones make room. */
export const MAX_ARRIVALS = 5;

/**
 * Finds what is new in a reading. A call counts once, when it first appears unclaimed; an order once, when it first
 * appears ready to be served. Something that drops out of a reading and comes back is not announced again.
 */
export function arrivalsIn(
  seen: Seen,
  calls: readonly ServiceCall[] | undefined,
  ready: readonly Order[] | undefined,
  now: number,
): Readonly<{ arrivals: Arrival[]; seen: Seen }> {
  const newCalls = unseen(seen.calls, calls);
  const newReady = unseen(seen.ready, ready);
  const arrivals: Arrival[] = [
    ...newCalls.fresh
      .filter((call) => call.status === "OPEN")
      .map((call): Arrival => ({ key: `call:${call.id}`, kind: "call", tableId: call.tableId, callType: call.type, at: now })),
    ...newReady.fresh.map(
      (order): Arrival => ({
        key: `ready:${order.id}`,
        kind: "ready",
        tableId: order.table.id,
        orderNumber: order.orderNumber,
        at: now,
      }),
    ),
  ];
  return { arrivals, seen: { calls: newCalls.seen, ready: newReady.seen } };
}

/**
 * Splits a reading into what was seen before and what is new. `fresh` stays empty for the first answer of a kind,
 * because everything in it was there before the panel opened.
 */
function unseen<T extends Readonly<{ id: string }>>(
  before: ReadonlySet<string> | null,
  items: readonly T[] | undefined,
): Readonly<{ seen: ReadonlySet<string> | null; fresh: T[] }> {
  if (!items) return { seen: before, fresh: [] };
  const seen = new Set(before ?? []);
  const fresh: T[] = [];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    fresh.push(item);
  }
  return { seen, fresh: before ? fresh : [] };
}

/** Adds new arrivals after the ones on screen, keeping the newest few. */
export function withArrivals(shown: readonly Arrival[], added: readonly Arrival[]): readonly Arrival[] {
  if (added.length === 0) return shown;
  return [...shown, ...added].slice(-MAX_ARRIVALS);
}
