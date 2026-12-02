"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/shared/lib/api";
import * as orderApi from "../api/order-api";
import { PendingKey } from "../model/idempotency";
import { outcomeUnknown, problemKind, type ProblemKind } from "../model/problem";
import type { CancelOrderInput, Cancellation } from "../model/types";

export type CancelState =
  | { kind: "idle" }
  | { kind: "submitting" }
  /** APPLIED: the order changed at once. REQUESTED: the kitchen has to confirm, the order does not change meanwhile. */
  | { kind: "done"; cancellation: Cancellation }
  | { kind: "failed"; problem: ProblemKind; outcomeUnknown: boolean; retryAfterSeconds?: number };

export type CancelController = {
  state: CancelState;
  submit: (input: CancelOrderInput) => Promise<void>;
  reset: () => void;
};

/**
 * Cancelling a whole order or chosen items. Like checkout, the Idempotency-Key is kept while the outcome is unknown, so
 * asking again after a lost answer returns the same cancellation instead of cancelling twice.
 */
export function useCancelOrder(orderId: string): CancelController {
  const [state, setState] = useState<CancelState>({ kind: "idle" });
  const key = useRef(new PendingKey());
  const working = useRef(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const submit = useCallback(
    async (input: CancelOrderInput) => {
      if (working.current) return;
      working.current = true;
      setState({ kind: "submitting" });
      try {
        const cancellation = await orderApi.cancelOrder(orderId, input, key.current.keyFor(input));
        key.current.release();
        if (alive.current) setState({ kind: "done", cancellation });
      } catch (error) {
        if (!alive.current) return;
        const unknown = outcomeUnknown(error);
        if (!unknown) key.current.release();
        setState({
          kind: "failed",
          problem: problemKind(error),
          outcomeUnknown: unknown,
          retryAfterSeconds: error instanceof ApiError ? error.retryAfterSeconds : undefined,
        });
      } finally {
        working.current = false;
      }
    },
    [orderId],
  );

  const reset = useCallback(() => setState({ kind: "idle" }), []);

  return { state, submit, reset };
}
