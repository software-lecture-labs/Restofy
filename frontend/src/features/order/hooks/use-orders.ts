"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as orderApi from "../api/order-api";
import { problemKind, type ProblemKind } from "../model/problem";
import type { OrderPage, OrderView } from "../model/types";
import { usePolling } from "./use-polling";

export type OrdersState =
  | { kind: "loading" }
  | { kind: "ready"; page: OrderPage }
  | { kind: "failed"; problem: ProblemKind };

/** Active orders change while the customer waits; finished ones do not, so only the active list is refreshed. */
export const ORDERS_POLL_MS = 10_000;

/** Never rejects: a failed read is a state, so the callers only decide what to keep on screen. */
function fetchOrders(view: OrderView): Promise<OrdersState> {
  return orderApi.listOrders(view).then(
    (page): OrdersState => ({ kind: "ready", page }),
    (error: unknown): OrdersState => ({ kind: "failed", problem: problemKind(error) }),
  );
}

/**
 * The guest's own orders of the current table session, one view (active, completed, cancelled) at a time. The server
 * only ever returns this guest's orders, so there is nothing to filter or hide here. A refresh that fails keeps the
 * list on screen: the customer is not shown an error page for one lost poll.
 */
export function useOrders(view: OrderView): { state: OrdersState; reload: () => void } {
  // The answer is kept with the view it belongs to, so switching views shows "loading" until the new answer arrives.
  const [result, setResult] = useState<{ view: OrderView; state: OrdersState } | null>(null);
  const currentView = useRef(view);

  const apply = useCallback((answerFor: OrderView, next: OrdersState, quiet: boolean) => {
    if (currentView.current !== answerFor) return;
    setResult((previous) =>
      quiet && next.kind === "failed" && previous?.view === answerFor && previous.state.kind === "ready"
        ? previous
        : { view: answerFor, state: next },
    );
  }, []);

  useEffect(() => {
    currentView.current = view;
    let active = true;
    void fetchOrders(view).then((next) => {
      if (active) apply(view, next, false);
    });
    return () => {
      active = false;
    };
  }, [view, apply]);

  const refresh = useCallback(() => void fetchOrders(view).then((next) => apply(view, next, true)), [view, apply]);

  usePolling(refresh, ORDERS_POLL_MS, view === "active");

  const state: OrdersState = result?.view === view ? result.state : { kind: "loading" };
  return { state, reload: refresh };
}
