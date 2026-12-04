import { useCallback, useEffect, useRef, useState } from "react";
import { problemOf, type Problem } from "@/shared/lib/api";
import { listCancellationRequests, listOrderCancellations, readOrder } from "../api/kitchen-api";
import type { CancellationRequest, KitchenOrderDetail, OrderCancellation } from "../model/types";

export interface OrderDetailState {
  detail: KitchenOrderDetail | null;
  /** The kitchen's own cancellation requests and the Order service's questions, or null while unknown. */
  requests: CancellationRequest[] | null;
  confirmations: OrderCancellation[] | null;
  problem: Problem | null;
  /** The cancellation history could not be read; the order itself may still be shown. */
  historyProblem: Problem | null;
  busy: boolean;
}

export interface OrderDetail extends OrderDetailState {
  reload: () => Promise<void>;
  /** Takes over the order as a command answered it, without reading it again. */
  put: (detail: KitchenOrderDetail) => void;
}

const initial: OrderDetailState = {
  detail: null,
  requests: null,
  confirmations: null,
  problem: null,
  historyProblem: null,
  busy: true,
};

/**
 * An opened order: its lines and times, and next to them, never merged into them, the cancellation requests. It is read
 * when the order is opened and after every command, not by a timer.
 */
export function useOrderDetail(orderId: string): OrderDetail {
  const [state, setState] = useState<OrderDetailState>(initial);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    const [detail, requests, confirmations] = await Promise.allSettled([
      readOrder(orderId),
      listCancellationRequests(orderId),
      listOrderCancellations(orderId),
    ]);
    if (request !== latest.current) return;
    const history = [requests, confirmations].find((answer) => answer.status === "rejected");
    setState((before) => ({
      detail: detail.status === "fulfilled" ? detail.value : before.detail,
      requests: requests.status === "fulfilled" ? requests.value : before.requests,
      confirmations: confirmations.status === "fulfilled" ? confirmations.value : before.confirmations,
      problem: detail.status === "rejected" ? problemOf(detail.reason) : null,
      historyProblem: history?.status === "rejected" ? problemOf(history.reason) : null,
      busy: false,
    }));
  }, [orderId]);

  useEffect(() => {
    void load();
    return () => {
      latest.current += 1;
    };
  }, [load]);

  const reload = useCallback(async () => {
    setState((before) => ({ ...before, busy: true }));
    await load();
  }, [load]);

  const put = useCallback((detail: KitchenOrderDetail) => setState((before) => ({ ...before, detail })), []);

  return { ...state, reload, put };
}
