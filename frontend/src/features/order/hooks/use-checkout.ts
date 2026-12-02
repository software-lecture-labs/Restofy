"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/shared/lib/api";
import * as orderApi from "../api/order-api";
import { PendingKey } from "../model/idempotency";
import { outcomeUnknown, priceChangedDetails, problemKind, type ProblemKind } from "../model/problem";
import type { Cart, PlacedOrder, PriceChangedDetails } from "../model/types";

export type CheckoutState =
  | { kind: "idle" }
  | { kind: "submitting" }
  | { kind: "placed"; order: PlacedOrder }
  /** The server priced the cart differently from what the customer reviewed; nothing was ordered. */
  | { kind: "review"; details: PriceChangedDetails }
  | {
      kind: "failed";
      problem: ProblemKind;
      /** true: the order may have been placed. Trying again is safe (same key, same order) and so is checking the orders. */
      outcomeUnknown: boolean;
      retryAfterSeconds?: number;
    };

export type CheckoutController = {
  state: CheckoutState;
  /** Orders exactly the cart the customer is looking at (its version, total and price fingerprint). */
  placeOrder: (cart: Cart, note: string) => Promise<void>;
  /** The customer saw the changed prices and accepts them: orders against the server's current cart. */
  acceptChangedPrices: (note: string) => Promise<void>;
  /** After an unknown outcome: asks again with exactly the same request, so the same key returns the same order. */
  retry: (cart: Cart, note: string) => Promise<void>;
  dismiss: () => void;
};

function noteOf(note: string): string | undefined {
  const trimmed = note.trim();
  return trimmed === "" ? undefined : trimmed;
}

/**
 * Placing the order. The money rules live on the server: the client only says which cart version, total and price
 * fingerprint the customer reviewed, and the server re-prices the cart and refuses (409 PRICE_CHANGED) when anything
 * differs. A refused price change is shown and has to be accepted explicitly. The Idempotency-Key is kept while the
 * outcome is unknown, so a second press after a lost answer returns the same order instead of ordering twice.
 */
export function useCheckout(onCartChanged: (cart: Cart) => void): CheckoutController {
  const [state, setState] = useState<CheckoutState>({ kind: "idle" });
  const key = useRef(new PendingKey());
  const working = useRef(false);
  const alive = useRef(true);
  const review = useRef<PriceChangedDetails | null>(null);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const submit = useCallback(
    async (input: orderApi.CheckoutInput) => {
      if (working.current) return;
      working.current = true;
      setState({ kind: "submitting" });
      try {
        const order = await orderApi.checkout(input, key.current.keyFor(input));
        key.current.release();
        review.current = null;
        if (alive.current) setState({ kind: "placed", order });
      } catch (error) {
        if (!alive.current) return;
        const changed = priceChangedDetails(error);
        if (changed) {
          key.current.release();
          review.current = changed;
          onCartChanged(changed.cart);
          setState({ kind: "review", details: changed });
          return;
        }
        const unknown = outcomeUnknown(error);
        // A definite refusal used nothing up; only an unknown outcome keeps the key (and the review) for the retry.
        if (!unknown) {
          key.current.release();
          review.current = null;
        }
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
    [onCartChanged],
  );

  const placeOrder = useCallback(
    (cart: Cart, note: string) => {
      review.current = null;
      return submit({
        expectedCartVersion: cart.version,
        expectedTotalMinor: cart.totals.grossMinor,
        note: noteOf(note),
        expectedPriceFingerprint: cart.priceFingerprint ?? undefined,
      });
    },
    [submit],
  );

  const acceptChangedPrices = useCallback(
    async (note: string) => {
      const details = review.current;
      if (!details) return;
      await submit({
        expectedCartVersion: details.currentCartVersion,
        expectedTotalMinor: details.currentTotalMinor,
        note: noteOf(note),
        expectedPriceFingerprint: details.currentPriceFingerprint,
        acknowledgePriceChanges: true,
      });
    },
    [submit],
  );

  const retry = useCallback(
    (cart: Cart, note: string) => (review.current ? acceptChangedPrices(note) : placeOrder(cart, note)),
    [acceptChangedPrices, placeOrder],
  );

  const dismiss = useCallback(() => {
    review.current = null;
    setState({ kind: "idle" });
  }, []);

  return { state, placeOrder, acceptChangedPrices, retry, dismiss };
}
