"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/shared/components/ui/button";
import * as orderApi from "../api/order-api";
import { announceCartCount, unitCount } from "../model/cart-events";
import { PendingKey } from "../model/idempotency";
import { outcomeUnknown, problemKind, type ProblemKind } from "../model/problem";
import type { CartCustomization } from "../model/types";
import { ProblemNotice } from "./problem-notice";

type AddToCartButtonProps = Readonly<{
  productId: string;
  /** What the product is called, for the accessible name and the confirmation. The server uses its own catalog name. */
  productName: string;
  quantity?: number;
  customization?: CartCustomization;
  disabled?: boolean;
  className?: string;
}>;

/**
 * The one entry the menu needs from the Order feature: "put this product in the guest's cart". It sends ids and a
 * quantity only (never a price or a name); the server looks the product up in the catalog and prices it. The
 * Idempotency-Key is kept while the outcome is unknown, so pressing again after a lost answer cannot add it twice.
 */
export function AddToCartButton({
  productId,
  productName,
  quantity = 1,
  customization,
  disabled = false,
  className = "",
}: AddToCartButtonProps) {
  const t = useTranslations("order.add");
  const [pending, setPending] = useState(false);
  const [added, setAdded] = useState(false);
  const [problem, setProblem] = useState<ProblemKind | null>(null);
  const key = useRef(new PendingKey());
  const working = useRef(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  async function add() {
    if (working.current) return;
    working.current = true;
    setPending(true);
    setProblem(null);
    setAdded(false);
    const input = { productId, quantity, ...customization };
    try {
      const cart = await orderApi.addCartItem(input, key.current.keyFor(input));
      key.current.release();
      announceCartCount(unitCount(cart));
      if (alive.current) setAdded(true);
    } catch (error) {
      // A definite refusal used nothing up; an unknown outcome keeps the key for the next press.
      if (!outcomeUnknown(error)) key.current.release();
      if (alive.current) setProblem(problemKind(error));
    } finally {
      working.current = false;
      if (alive.current) setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <Button
        className={className}
        onClick={() => void add()}
        disabled={disabled || pending}
        aria-label={t("label", { name: productName })}
      >
        {pending ? t("adding") : t("add")}
      </Button>
      {added ? (
        <p role="status" className="text-sm text-brand-text">
          {t("added", { name: productName })}
        </p>
      ) : null}
      {problem ? <ProblemNotice problem={problem} /> : null}
    </div>
  );
}
