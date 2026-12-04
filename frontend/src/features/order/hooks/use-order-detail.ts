"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as orderApi from "../api/order-api";
import { problemKind, type ProblemKind } from "../model/problem";
import type { Cancellation, OrderDetail, OrderHistoryEntry } from "../model/types";
import { usePolling } from "./use-polling";

export type OrderDetailState =
  | { kind: "loading" }
  | {
      kind: "ready";
      order: OrderDetail;
      /** Oldest first. Empty when the timeline could not be read: the order itself is still shown. */
      history: OrderHistoryEntry[];
      cancellations: Cancellation[];
    }
  | { kind: "failed"; problem: ProblemKind };

export const ORDER_POLL_MS = 8_000;

type Loaded = Extract<OrderDetailState, { kind: "ready" }>;

/**
 * Reads the order, its timeline and its cancellations. The order is required; the other two are extras, so failing to
 * read them leaves the order on screen (with what was shown before, when there was something). Never rejects.
 */
async function fetchOrder(orderId: string, previous: Loaded | null): Promise<OrderDetailState> {
  const [order, history, cancellations] = await Promise.allSettled([
    orderApi.getOrder(orderId),
    orderApi.getOrderHistory(orderId),
    orderApi.getCancellations(orderId),
  ]);
  if (order.status === "rejected") return { kind: "failed", problem: problemKind(order.reason) };
  return {
    kind: "ready",
    order: order.value,
    history: history.status === "fulfilled" ? history.value.entries : (previous?.history ?? []),
    cancellations:
      cancellations.status === "fulfilled" ? cancellations.value.cancellations : (previous?.cancellations ?? []),
  };
}

function isFinished(state: OrderDetailState): boolean {
  return state.kind === "ready" && ["COMPLETED", "CANCELLED"].includes(state.order.fulfillmentStatus);
}

/** One order with its status timeline and cancellation requests. A finished order is not polled again. */
export function useOrderDetail(orderId: string): { state: OrderDetailState; reload: () => void } {
  // The answer is kept with the order it belongs to, so another order never shows this one's data.
  const [result, setResult] = useState<{ orderId: string; state: OrderDetailState } | null>(null);
  const current = useRef({ orderId, result });

  useEffect(() => {
    current.current = { orderId, result };
  });

  const apply = useCallback((answerFor: string, next: OrderDetailState) => {
    if (current.current.orderId !== answerFor) return;
    setResult((previous) =>
      next.kind === "failed" && previous?.orderId === answerFor && previous.state.kind === "ready"
        ? previous
        : { orderId: answerFor, state: next },
    );
  }, []);

  useEffect(() => {
    let active = true;
    void fetchOrder(orderId, null).then((next) => {
      if (active) apply(orderId, next);
    });
    return () => {
      active = false;
    };
  }, [orderId, apply]);

  const refresh = useCallback(() => {
    const { result: shown } = current.current;
    const previous = shown?.orderId === orderId && shown.state.kind === "ready" ? shown.state : null;
    void fetchOrder(orderId, previous).then((next) => apply(orderId, next));
  }, [orderId, apply]);

  const state: OrderDetailState = result?.orderId === orderId ? result.state : { kind: "loading" };
  usePolling(refresh, ORDER_POLL_MS, !isFinished(state));

  return { state, reload: refresh };
}
