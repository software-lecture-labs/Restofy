"use client";

import { useTranslations } from "next-intl";
import type { FulfillmentStatus, PaymentStatus } from "../model/types";

const FULFILLMENT_STYLE: Record<FulfillmentStatus, string> = {
  RECEIVED: "border-brand text-brand-text",
  PREPARING: "border-brand text-brand-text",
  READY: "border-brand bg-brand text-brand-fg",
  SERVED: "border-line text-fg",
  COMPLETED: "border-line text-fg-muted",
  CANCELLED: "border-danger text-danger",
};

const PAYMENT_STYLE: Partial<Record<PaymentStatus, string>> = {
  PAID: "border-brand text-brand-text",
  FAILED: "border-danger text-danger",
};

const BADGE = "inline-flex items-center rounded-full border px-3 py-1 text-sm font-semibold";

/** The status is always written out; the colour only supports the text. */
export function FulfillmentBadge({ status }: Readonly<{ status: FulfillmentStatus }>) {
  const t = useTranslations("order.status.fulfillment");
  return <span className={`${BADGE} ${FULFILLMENT_STYLE[status] ?? "border-line text-fg"}`}>{t(status)}</span>;
}

export function PaymentBadge({ status }: Readonly<{ status: PaymentStatus }>) {
  const t = useTranslations("order.status.payment");
  const style = PAYMENT_STYLE[status] ?? "border-line text-fg-muted";
  return <span className={`${BADGE} ${style}`}>{t(status)}</span>;
}
