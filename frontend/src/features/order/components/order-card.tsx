"use client";

import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useCustomerRoutes } from "./customer-route-scope";
import { useMoney } from "../hooks/use-money";
import type { OrderSummary } from "../model/types";
import { FulfillmentBadge } from "./status-badge";

/** One row of the order list: number, status, size, amount and time. The whole card opens the order. */
export function OrderCard({ order }: Readonly<{ order: OrderSummary }>) {
  const routes = useCustomerRoutes();
  const t = useTranslations("order.orders.card");
  const format = useFormatter();
  const money = useMoney();

  return (
    <li>
      <Link
        href={routes.order(order.orderId)}
        aria-label={t("details", { orderNo: order.orderNo })}
        className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4 hover:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        <span className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-lg font-semibold text-fg">{t("orderNo", { orderNo: order.orderNo })}</span>
          <FulfillmentBadge status={order.fulfillmentStatus} />
        </span>
        <span className="flex flex-wrap items-baseline justify-between gap-2 text-fg-muted">
          <span>{t("units", { count: order.unitCount })}</span>
          {order.grossMinor === undefined || !order.currency ? null : (
            <span className="font-semibold text-fg">{money(order.grossMinor, order.currency)}</span>
          )}
        </span>
        <span className="text-sm text-fg-muted">
          {t("placedAt", { time: format.dateTime(new Date(order.placedAt), { dateStyle: "medium", timeStyle: "short" }) })}
        </span>
      </Link>
    </li>
  );
}
