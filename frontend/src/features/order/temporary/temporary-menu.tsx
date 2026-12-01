"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/shared/components/ui/button";
import { ApiError } from "@/shared/lib/api";
import { AddToCartButton } from "../components/add-to-cart-button";
import { CustomerShell } from "../components/customer-shell";
import { formatMoney } from "./format-money";
import { listMenuProducts, type MenuCard } from "./menu-api";
import { RESTAURANT_KEY } from "./table-entry";

type State =
  | { kind: "loading" }
  | { kind: "ready"; products: MenuCard[] }
  | { kind: "failed"; problem: "noRestaurant" | "sessionEnded" | "unavailable" };

function problemOf(error: unknown): "sessionEnded" | "unavailable" {
  // Without a verified guest session the public menu answers 404 on purpose; a 401 means the same thing here.
  return error instanceof ApiError && (error.status === 404 || error.status === 401) ? "sessionEnded" : "unavailable";
}

async function fetchMenu(): Promise<State> {
  const restaurantId = sessionStorage.getItem(RESTAURANT_KEY);
  if (!restaurantId) return { kind: "failed", problem: "noRestaurant" };
  try {
    return { kind: "ready", products: await listMenuProducts(restaurantId) };
  } catch (error) {
    return { kind: "failed", problem: problemOf(error) };
  }
}

/**
 * TEMPORARY stand-in for the Menu screen (see README.md): a flat list of the public menu with an "add to cart" button
 * per product, so the Order screens can be tried end to end. No categories, options, images or search; the real menu
 * replaces all of it and only needs to place `AddToCartButton` on its product cards.
 */
export function TemporaryMenu() {
  const t = useTranslations("tempMenu");
  const locale = useLocale();
  const [state, setState] = useState<State>({ kind: "loading" });

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void fetchMenu().then((next) => {
      if (active) setState(next);
    });
    return () => {
      active = false;
    };
  }, [attempt]);

  function retry() {
    setState({ kind: "loading" });
    setAttempt((count) => count + 1);
  }

  function body() {
    if (state.kind === "loading") {
      return (
        <p role="status" className="text-fg-muted">
          {t("loading")}
        </p>
      );
    }
    if (state.kind === "failed") {
      return (
        <div className="flex flex-col gap-4">
          <p role="alert" className="text-danger">
            {t(`problems.${state.problem}`)}
          </p>
          {state.problem === "unavailable" ? <Button onClick={retry}>{t("retry")}</Button> : null}
        </div>
      );
    }
    if (state.products.length === 0) return <p className="text-fg-muted">{t("empty")}</p>;

    return (
      <ul className="flex flex-col gap-3">
        {state.products.map((product) => (
          <li key={product.id} className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-lg font-semibold text-fg [overflow-wrap:anywhere]">{product.name}</h2>
              <p className="shrink-0 font-semibold text-fg">
                {product.basePrice === null || !product.currency
                  ? t("noPrice")
                  : formatMoney(product.basePrice, product.currency, locale)}
              </p>
            </div>
            {product.summary ? <p className="text-sm text-fg-muted [overflow-wrap:anywhere]">{product.summary}</p> : null}
            {product.canOrder ? null : <p className="text-sm font-medium text-danger">{t("unavailable")}</p>}
            <AddToCartButton productId={product.id} productName={product.name} disabled={!product.canOrder} />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <CustomerShell>
      <p role="note" className="rounded-2xl border border-dashed border-line px-4 py-3 text-sm text-fg-muted">
        {t("notice")}
      </p>
      <h1 className="text-2xl font-semibold text-fg">{t("heading")}</h1>
      {body()}
    </CustomerShell>
  );
}
