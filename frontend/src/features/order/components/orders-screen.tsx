"use client";

import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/shared/components/ui/button";
import { useCustomerRoutes } from "./customer-route-scope";
import { useOrders } from "../hooks/use-orders";
import type { OrderView } from "../model/types";
import { CustomerShell } from "./customer-shell";
import { OrderCard } from "./order-card";
import { ProblemNotice } from "./problem-notice";
import { SessionEnded } from "./session-ended";

const VIEWS: OrderView[] = ["active", "completed", "cancelled"];

/** The guest's own orders of this table session, by status group. Active orders refresh by themselves. */
export function OrdersScreen() {
  const routes = useCustomerRoutes();
  const t = useTranslations("order.orders");
  const [view, setView] = useState<OrderView>("active");
  const { state, reload } = useOrders(view);

  function list() {
    if (state.kind === "loading") {
      return (
        <output className="text-fg-muted">
          {t("loading")}
        </output>
      );
    }
    if (state.kind === "failed") {
      return state.problem === "sessionEnded" ? (
        <SessionEnded />
      ) : (
        <div className="flex flex-col gap-4">
          <ProblemNotice problem={state.problem} />
          <Button onClick={reload}>{t("retry")}</Button>
        </div>
      );
    }
    if (state.page.items.length === 0) {
      return (
        <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-6">
          <p className="text-fg-muted">{t(`empty.${view}`)}</p>
          {view === "active" ? (
            <Link
              href={routes.menu}
              className="inline-flex h-12 w-full items-center justify-center rounded-2xl bg-brand px-6 text-base font-semibold text-brand-fg hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
            >
              {t("empty.toMenu")}
            </Link>
          ) : null}
        </section>
      );
    }
    return (
      <ul className="flex flex-col gap-3">
        {state.page.items.map((order) => (
          <OrderCard key={order.orderId} order={order} />
        ))}
      </ul>
    );
  }

  return (
    <CustomerShell>
      <h1 className="text-2xl font-semibold text-fg">{t("heading")}</h1>
      <fieldset className="min-w-0">
        <legend className="sr-only">{t("views.label")}</legend>
        <div className="flex flex-wrap gap-2">
          {VIEWS.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={view === option}
              onClick={() => setView(option)}
              className="inline-flex min-h-11 items-center rounded-full border border-line px-4 text-base font-medium text-fg hover:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand aria-pressed:border-brand aria-pressed:bg-brand aria-pressed:text-brand-fg"
            >
              {t(`views.${option}`)}
            </button>
          ))}
        </div>
      </fieldset>
      {/* The list region is announced politely when an active order's status refreshes. */}
      <div aria-live="polite">{list()}</div>
    </CustomerShell>
  );
}
