import { useCallback, useRef, useState } from "react";
import { listTableOrders, readTable } from "../api/waiter-api";
import { waiterProblemOf, type WaiterProblem } from "../model/problems";
import type { Order, TableDetail } from "../model/types";
import { usePolling } from "./use-polling";
import { BOARD_INTERVAL } from "./use-waiter-board";

/** More orders than this in one sitting are not expected; the orders page lists any number. */
const ORDERS_SHOWN = 50;

export type TableDetailState = Readonly<{
  detail: TableDetail | null;
  orders: readonly Order[] | null;
  totalOrders: number;
  problem: WaiterProblem | null;
  loading: boolean;
  refresh: () => Promise<void>;
}>;

/** One table with its open calls and the orders of its live session, read again while it is open. */
export function useTableDetail(tableId: string): TableDetailState {
  const [state, setState] = useState<Omit<TableDetailState, "refresh">>({
    detail: null,
    orders: null,
    totalOrders: 0,
    problem: null,
    loading: true,
  });
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++latest.current;
    setState((before) => ({ ...before, loading: true }));
    try {
      const [detail, orders] = await Promise.all([
        readTable(tableId),
        listTableOrders(tableId, { size: ORDERS_SHOWN }),
      ]);
      if (request !== latest.current) return;
      setState({ detail, orders: orders.items, totalOrders: orders.totalElements, problem: null, loading: false });
    } catch (error) {
      if (request !== latest.current) return;
      setState((before) => ({ ...before, problem: waiterProblemOf(error), loading: false }));
    }
  }, [tableId]);

  usePolling(refresh, BOARD_INTERVAL);
  return { ...state, refresh };
}
