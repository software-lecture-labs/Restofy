import { useCallback, useRef, useState } from "react";
import { listAllTables, listAwaitingDelivery, listOpenCalls } from "../api/waiter-api";
import { waiterProblemOf, type WaiterProblem } from "../model/problems";
import type { Order, ServiceCall, TableSummary } from "../model/types";
import { usePolling } from "./use-polling";

/**
 * How often the board asks again. Each round costs two Order reads (tables, queue) of the 60 a waiter may make per
 * minute and 300 per restaurant (docs/waiter/api.md §2.1), which leaves room for the open table and the orders page.
 */
export const BOARD_INTERVAL = 15_000;

export type BoardState = Readonly<{
  /** Null until the first answer; kept when a later reading fails. */
  tables: readonly TableSummary[] | null;
  openCalls: readonly ServiceCall[] | null;
  awaitingDelivery: readonly Order[] | null;
  problem: WaiterProblem | null;
  loading: boolean;
  /** When the last complete answer arrived. */
  updatedAt: number | null;
}>;

export type Board = BoardState & Readonly<{ refresh: () => Promise<void> }>;

const initial: BoardState = {
  tables: null,
  openCalls: null,
  awaitingDelivery: null,
  problem: null,
  loading: true,
  updatedAt: null,
};

/**
 * What every waiter screen shows: the tables, the calls that wait for someone, and the orders that are ready to be
 * served. The three are read together; there is no atomic snapshot across QR, Order and Waiter, so a moment of
 * disagreement between them is normal and goes away with the next reading.
 */
export function useWaiterBoard(enabled = true): Board {
  const [state, setState] = useState<BoardState>(initial);
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++latest.current;
    setState((before) => ({ ...before, loading: true }));
    const [tables, openCalls, awaitingDelivery] = await Promise.allSettled([
      listAllTables(),
      listOpenCalls(),
      listAwaitingDelivery(),
    ]);
    if (request !== latest.current) return;
    const failure = [tables, openCalls, awaitingDelivery].find((answer) => answer.status === "rejected");
    setState((before) => ({
      tables: tables.status === "fulfilled" ? tables.value : before.tables,
      openCalls: openCalls.status === "fulfilled" ? openCalls.value : before.openCalls,
      awaitingDelivery: awaitingDelivery.status === "fulfilled" ? awaitingDelivery.value : before.awaitingDelivery,
      problem: failure ? waiterProblemOf(failure.reason) : null,
      loading: false,
      updatedAt: failure ? before.updatedAt : Date.now(),
    }));
  }, []);

  usePolling(refresh, BOARD_INTERVAL, enabled);
  return { ...state, refresh };
}
