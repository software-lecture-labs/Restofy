"use client";

import { useFormatter, useTranslations } from "next-intl";
import type { Order, OrderItem } from "../model/types";
import { StatusTag, type Tone } from "./status-tag";

const preparationTones: Record<string, Tone> = {
  WAITING: "busy",
  PREPARING: "busy",
  READY: "ready",
  CANCELLED: "danger",
};

/** Kitchen's state of the order as Order last heard it; nothing known yet is not "not ready". */
export function PreparationTag({ order }: Readonly<{ order: Order }>) {
  const t = useTranslations("waiter.order.preparation");
  const status = order.preparation?.status;
  if (order.deliveryStatus === "SERVED") return <StatusTag tone="free">{t("served")}</StatusTag>;
  if (!status) return <StatusTag tone="info">{t("unknown")}</StatusTag>;
  return <StatusTag tone={preparationTones[status] ?? "info"}>{t(status)}</StatusTag>;
}

/** Only states that differ from a plain accepted order are shown. */
export function BusinessTag({ order }: Readonly<{ order: Order }>) {
  const t = useTranslations("waiter.order.business");
  if (order.businessStatus === "ACCEPTED") return null;
  const tone: Tone = order.businessStatus === "COMPLETED" ? "free" : "danger";
  return <StatusTag tone={tone}>{t(order.businessStatus)}</StatusTag>;
}

/** Payment's summary as Order holds it, with the time it is from. A display, never a proof of payment. */
export function PaymentNote({ order }: Readonly<{ order: Order }>) {
  const t = useTranslations("waiter.order.payment");
  const format = useFormatter();
  const payment = order.payment;
  if (!payment) return <span className="text-fg-muted">{t("none")}</span>;
  const asOf = payment.asOf ? format.dateTime(new Date(payment.asOf), { hour: "2-digit", minute: "2-digit" }) : null;
  return (
    <span className={payment.status === "PAID" ? "text-fg" : "text-fg-muted"}>
      {t(payment.status)}
      {asOf && <span className="text-fg-muted"> · {t("asOf", { time: asOf })}</span>}
    </span>
  );
}

export function Money({ amount, currency }: Readonly<{ amount: number | null; currency: string }>) {
  const format = useFormatter();
  if (amount === null) return <span className="text-fg-muted">—</span>;
  return <span className="tabular-nums">{format.number(amount, { style: "currency", currency })}</span>;
}

/** The items as the kitchen and the guest see them: what is still to be served, what was cancelled, the changes. */
export function OrderItems({ items, compact = false }: Readonly<{ items: readonly OrderItem[]; compact?: boolean }>) {
  const t = useTranslations("waiter.order");
  if (items.length === 0) return <p className="text-fg-muted">{t("noItems")}</p>;
  if (compact) {
    return (
      <p className="text-fg-muted">
        {items
          .filter((item) => item.remainingQuantity > 0)
          .map((item) => t("itemLine", { quantity: item.remainingQuantity, name: item.productName }))
          .join(", ") || t("allCancelled")}
      </p>
    );
  }
  return (
    <ul className="flex flex-col gap-1.5">
      {items.map((item) => (
        <li key={item.id} className="leading-snug">
          <span className={`inline-flex items-baseline gap-2 ${item.remainingQuantity === 0 ? "text-fg-muted line-through" : "font-semibold"}`}>
            <span aria-hidden="true" className="w-display inline-grid min-w-7 place-items-center rounded-md bg-surface-muted px-1 text-base font-extrabold">
              {item.remainingQuantity || item.quantity}
            </span>
            <span className="sr-only">{t("itemLine", { quantity: item.remainingQuantity || item.quantity, name: item.productName })}</span>
            <span aria-hidden="true">{item.productName}</span>
          </span>
          {item.cancelledQuantity > 0 && (
            <span className="ms-2 text-sm text-danger">{t("cancelledQuantity", { count: item.cancelledQuantity })}</span>
          )}
          {item.options.length > 0 && (
            <ul className="ms-9 text-sm text-fg-muted">
              {item.options.map((option) => (
                <li key={`${option.action}:${option.name}`}>
                  {t(option.action === "ADD" ? "optionAdd" : "optionRemove", {
                    name: option.name,
                    quantity: option.quantity,
                  })}
                </li>
              ))}
            </ul>
          )}
          {item.note && <p className="ms-9 text-sm italic text-fg-muted">“{item.note}”</p>}
        </li>
      ))}
    </ul>
  );
}

/**
 * Whether a serve button makes sense: the screen only hides it when the order cannot be served by its own data. Order
 * still decides at the moment of the command, which may be refused all the same.
 */
export function looksServable(order: Order): boolean {
  return (
    order.preparation?.status === "READY" &&
    order.deliveryStatus === "PENDING" &&
    order.businessStatus !== "CANCELLED" &&
    order.businessStatus !== "COMPLETED" &&
    order.session.current &&
    order.serveCommand === null &&
    order.version !== null
  );
}
