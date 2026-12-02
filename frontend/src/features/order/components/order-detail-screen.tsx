"use client";

import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@/shared/components/ui/button";
import { useCustomerRoutes } from "./customer-route-scope";
import { useMoney } from "../hooks/use-money";
import { useOrderDetail } from "../hooks/use-order-detail";
import type { CancellationStatus, OrderDetail, OrderItem } from "../model/types";
import { CancelOrderPanel } from "./cancel-order-panel";
import { CustomerShell } from "./customer-shell";
import { OrderTimeline } from "./order-timeline";
import { ProblemNotice } from "./problem-notice";
import { SessionEnded } from "./session-ended";
import { FulfillmentBadge, PaymentBadge } from "./status-badge";

const BACK_LINK =
  "inline-flex min-h-11 items-center self-start text-base font-medium text-brand-text underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

function cancellationLabel(status: CancellationStatus) {
  if (status === "REQUESTED") return "requested";
  if (status === "APPLIED") return "applied";
  return "rejected";
}

function Item({ item, currency }: Readonly<{ item: OrderItem; currency?: string }>) {
  const t = useTranslations("order.detail");
  const money = useMoney();
  const removed = item.removedIngredients.map((ingredient) => ingredient.name).join(", ");
  const extras = item.extras.map((extra) => (extra.quantity > 1 ? `${extra.quantity} × ${extra.name}` : extra.name)).join(", ");

  return (
    <li className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <span className="font-semibold text-fg [overflow-wrap:anywhere]">{item.name}</span>
        {item.lineGrossMinor !== undefined && currency ? (
          <span className="shrink-0 font-semibold text-fg">{money(item.lineGrossMinor, currency)}</span>
        ) : null}
      </div>
      <span className="text-sm text-fg-muted">{t("quantity", { count: item.quantity })}</span>
      {item.cancelledQuantity > 0 ? (
        <span className="text-sm font-medium text-danger">{t("cancelledQuantity", { count: item.cancelledQuantity })}</span>
      ) : null}
      {removed ? <span className="text-sm text-fg-muted [overflow-wrap:anywhere]">{t("removed", { list: removed })}</span> : null}
      {extras ? <span className="text-sm text-fg-muted [overflow-wrap:anywhere]">{t("extras", { list: extras })}</span> : null}
      {item.note ? <span className="text-sm text-fg-muted [overflow-wrap:anywhere]">{t("note", { note: item.note })}</span> : null}
    </li>
  );
}

function Amounts({ order }: Readonly<{ order: OrderDetail }>) {
  const t = useTranslations("order.detail.amounts");
  const money = useMoney();
  const { currency, amounts } = order;
  if (!currency || !amounts) return null;

  const rows: [string, number | undefined][] = [
    [t("original"), amounts.grossMinor],
    ...(order.cancelledGrossMinor ? ([[t("cancelled"), order.cancelledGrossMinor]] as [string, number][]) : []),
    ...(order.cancelledGrossMinor ? ([[t("active"), order.activeGrossMinor]] as [string, number | undefined][]) : []),
    [t("due"), order.currentDueMinor],
  ];

  return (
    <section aria-labelledby="amounts-heading" className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4">
      <h2 id="amounts-heading" className="text-lg font-semibold text-fg">
        {t("heading")}
      </h2>
      <dl className="flex flex-col gap-1">
        {rows.map(([label, minor]) =>
          minor === undefined ? null : (
            <div key={label} className="flex items-baseline justify-between gap-3">
              <dt className="text-fg-muted">{label}</dt>
              <dd className="font-semibold text-fg">{money(minor, currency)}</dd>
            </div>
          ),
        )}
      </dl>
    </section>
  );
}

/**
 * One order: its status in words, what was ordered, the amounts, the status history and the cancellation requests,
 * with the means to cancel it while that is still possible. It refreshes by itself until the order is finished.
 */
export function OrderDetailScreen({ orderId }: Readonly<{ orderId: string }>) {
  const routes = useCustomerRoutes();
  const t = useTranslations("order.detail");
  const tStatus = useTranslations("order.status.fulfillmentHint");
  const tCancellations = useTranslations("order.detail.cancellations");
  const tOrders = useTranslations("order.orders");
  const format = useFormatter();
  const { state, reload } = useOrderDetail(orderId);
  const when = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short" });

  function body() {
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
          <Button onClick={reload}>{tOrders("retry")}</Button>
        </div>
      );
    }

    const { order, history, cancellations } = state;
    return (
      <>
        <h1 className="text-2xl font-semibold text-fg">{t("heading", { orderNo: order.orderNo })}</h1>

        <section aria-label={t("statusLabel")} className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4" aria-live="polite">
          <div className="flex flex-wrap items-center gap-2">
            <FulfillmentBadge status={order.fulfillmentStatus} />
            {order.paymentStatus ? <PaymentBadge status={order.paymentStatus} /> : null}
          </div>
          <p className="text-fg">{tStatus(order.fulfillmentStatus)}</p>
          <p className="text-sm text-fg-muted">
            {t("placedAt")}: {when(order.placedAt)}
          </p>
          {order.servedAt ? (
            <p className="text-sm text-fg-muted">
              {t("servedAt")}: {when(order.servedAt)}
            </p>
          ) : null}
        </section>

        <section aria-labelledby="items-heading" className="flex flex-col gap-3">
          <h2 id="items-heading" className="text-lg font-semibold text-fg">
            {t("itemsHeading")}
          </h2>
          <ul className="flex flex-col gap-3">
            {order.items.map((item) => (
              <Item key={item.orderItemId} item={item} currency={order.currency} />
            ))}
          </ul>
          {order.note ? <p className="text-sm text-fg-muted [overflow-wrap:anywhere]">{t("orderNote", { note: order.note })}</p> : null}
        </section>

        <Amounts order={order} />

        {cancellations.length > 0 ? (
          <section aria-labelledby="cancellations-heading" className="flex flex-col gap-3">
            <h2 id="cancellations-heading" className="text-lg font-semibold text-fg">
              {tCancellations("heading")}
            </h2>
            <ul className="flex flex-col gap-2">
              {cancellations.map((cancellation) => (
                <li key={cancellation.cancellationId} className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-4">
                  <span className="font-medium text-fg">
                    {tCancellations(cancellation.scope === "FULL" ? "full" : "partial")} ·{" "}
                    {tCancellations(cancellationLabel(cancellation.status))}
                  </span>
                  {cancellation.reasonPending ? (
                    <span className="text-sm text-fg-muted">{tCancellations("reasonPending")}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <CancelOrderPanel order={order} onDone={reload} />

        {history.length > 0 ? (
          <section aria-labelledby="timeline-heading" className="flex flex-col gap-3">
            <h2 id="timeline-heading" className="text-lg font-semibold text-fg">
              {t("timeline.heading")}
            </h2>
            <OrderTimeline entries={history} />
          </section>
        ) : null}
      </>
    );
  }

  return (
    <CustomerShell>
      <Link href={routes.orders} className={BACK_LINK}>
        ← {t("back")}
      </Link>
      {body()}
    </CustomerShell>
  );
}
