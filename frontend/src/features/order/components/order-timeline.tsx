"use client";

import { useFormatter, useTranslations } from "next-intl";
import type { FulfillmentStatus, OrderHistoryEntry, PaymentStatus } from "../model/types";

/** What happened to the order and when, oldest first. Staff identities are never part of what the guest receives. */
export function OrderTimeline({ entries }: Readonly<{ entries: OrderHistoryEntry[] }>) {
  const t = useTranslations("order.detail.timeline");
  const tFulfillment = useTranslations("order.status.fulfillment");
  const tPayment = useTranslations("order.status.payment");
  const format = useFormatter();

  function label(entry: OrderHistoryEntry): string {
    return entry.axis === "PAYMENT"
      ? t("payment", { status: tPayment(entry.toStatus as PaymentStatus) })
      : t("fulfillment", { status: tFulfillment(entry.toStatus as FulfillmentStatus) });
  }

  return (
    <ol className="flex flex-col gap-3 border-l-2 border-line pl-4">
      {entries.map((entry, index) => (
        <li key={`${entry.axis}-${entry.toStatus}-${entry.occurredAt}-${index}`} className="flex flex-col gap-0.5">
          <span className="font-medium text-fg">{label(entry)}</span>
          <time dateTime={entry.occurredAt} className="text-sm text-fg-muted">
            {format.dateTime(new Date(entry.occurredAt), { dateStyle: "medium", timeStyle: "short" })}
          </time>
          {entry.reason ? <span className="text-sm text-fg-muted [overflow-wrap:anywhere]">{t("reason", { reason: entry.reason })}</span> : null}
        </li>
      ))}
    </ol>
  );
}
