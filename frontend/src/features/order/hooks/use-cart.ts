"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/shared/lib/api";
import * as orderApi from "../api/order-api";
import { announceCartCount, unitCount } from "../model/cart-events";
import { isSessionEnded, problemKind, type ProblemKind } from "../model/problem";
import type { Cart } from "../model/types";

export type CartState =
  | { kind: "loading" }
  | { kind: "ready"; cart: Cart }
  | { kind: "failed"; problem: ProblemKind };

export type CartController = {
  state: CartState;
  /** A change is on its way: the controls wait instead of sending a second one. */
  busy: boolean;
  /** The last change was refused (the cart on screen is then the server's current one). */
  problem: ProblemKind | null;
  reload: () => Promise<void>;
  /** Replaces the shown cart with one the server just answered (for example inside a PRICE_CHANGED answer). */
  adopt: (cart: Cart) => void;
  setQuantity: (cartItemId: string, quantity: number) => Promise<void>;
  remove: (cartItemId: string) => Promise<void>;
  clear: () => Promise<void>;
};

/**
 * The guest's own cart. Every change names the cart version the customer is looking at, so a change made from
 * another tab or phone is answered with CART_VERSION_CONFLICT instead of silently overwriting it; the cart is then
 * reloaded and the customer is told it changed.
 */
export function useCart(): CartController {
  const [state, setState] = useState<CartState>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ProblemKind | null>(null);
  const alive = useRef(true);
  const working = useRef(false);
  const version = useRef<number | null>(null);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const show = useCallback((cart: Cart) => {
    version.current = cart.version;
    setState({ kind: "ready", cart });
    announceCartCount(unitCount(cart));
  }, []);

  const fail = useCallback((error: unknown) => {
    if (isSessionEnded(error)) setState({ kind: "failed", problem: "sessionEnded" });
    else setState((current) => (current.kind === "ready" ? current : { kind: "failed", problem: problemKind(error) }));
  }, []);

  const reload = useCallback(async () => {
    try {
      const cart = await orderApi.getCart();
      if (alive.current) show(cart);
    } catch (error) {
      if (alive.current) fail(error);
    }
  }, [show, fail]);

  useEffect(() => {
    let active = true;
    orderApi
      .getCart()
      .then((cart) => {
        if (active) show(cart);
      })
      .catch((error: unknown) => {
        if (active) fail(error);
      });
    return () => {
      active = false;
    };
  }, [show, fail]);

  const change = useCallback(
    async (action: (expectedVersion: number) => Promise<Cart>) => {
      if (working.current || version.current === null) return;
      working.current = true;
      setBusy(true);
      setProblem(null);
      try {
        const cart = await action(version.current);
        if (alive.current) show(cart);
      } catch (error) {
        if (!alive.current) return;
        if (isSessionEnded(error)) {
          fail(error);
        } else {
          setProblem(problemKind(error));
          // The shown cart may be stale (version conflict) or out of step with the server: show the server's.
          if (error instanceof ApiError && error.status !== 0) await reload();
        }
      } finally {
        working.current = false;
        if (alive.current) setBusy(false);
      }
    },
    [show, fail, reload],
  );

  return {
    state,
    busy,
    problem,
    reload,
    adopt: show,
    setQuantity: (cartItemId, quantity) =>
      change((expected) => orderApi.setCartItemQuantity(cartItemId, quantity, expected)),
    remove: (cartItemId) => change((expected) => orderApi.removeCartItem(cartItemId, expected)),
    clear: () => change((expected) => orderApi.clearCart(expected)),
  };
}
