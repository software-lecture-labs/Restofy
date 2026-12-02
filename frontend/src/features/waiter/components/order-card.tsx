"use client";

import { useTranslations } from "next-intl";
import { ActionButton } from "@/shared/components/ui/action-button";
import { LineIcon } from "@/shared/components/ui/line-icon";
import { intents } from "../hooks/use-waiter-actions";
import { useTableTitle } from "../hooks/use-table-title";
import { LATE_AFTER_MINUTES, minutesSince } from "../model/board";
import type { Order } from "../model/types";
import { BusinessTag, Money, OrderItems, PaymentNote, PreparationTag, looksServable } from "./order-parts";
import { StatusTag } from "./status-tag";
import { useWaiter } from "./waiter-context";

const CHECK_ICON = ["M5 12l5 5L20 7"];

type OrderCardProps = Readonly<{
  order: Order;
  now: number;
  /** In the queue the table is part of the heading; inside a table it is already known. */
  showTable?: boolean;
  compact?: boolean;
  onDetail?: () => void;
  /** Runs after a serve command or a result check, to read the surrounding view again. */
  afterAction?: () => unknown;
}>;

/** One order with what the waiter can do about it now. */
export function OrderCard({ order, now, showTable = false, compact = false, onDetail, afterAction }: OrderCardProps) {
  const t = useTranslations("waiter.order");
  const titleOf = useTableTitle();
  const waited = minutesSince(order.preparation?.readyAt, now);
  const waitingToBeServed = order.preparation?.status === "READY" && order.deliveryStatus === "PENDING";
  const late = waitingToBeServed && waited !== null && waited >= LATE_AFTER_MINUTES;

  return (
    <article
      aria-label={t("label", { number: order.orderNumber })}
      className={`flex flex-col gap-3 rounded-2xl border bg-canvas p-3.5 ${waitingToBeServed ? "w-card-ready" : "border-line"}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="flex flex-col">
          {showTable && (
            <span className="text-xs font-bold tracking-[0.1em] text-fg-muted uppercase">
              {titleOf(order.table)}
              <span className="sr-only"> · </span>
            </span>
          )}
          <span className="w-display text-2xl leading-tight font-extrabold">
            {t("number", { number: order.orderNumber })}
          </span>
        </h3>
        <div className="flex flex-wrap gap-1.5">
          <BusinessTag order={order} />
          <PreparationTag order={order} />
          {waitingToBeServed && waited !== null && (
            <StatusTag tone={late ? "call" : "info"}>{t("waitingFor", { minutes: waited })}</StatusTag>
          )}
        </div>
      </div>
      <div aria-hidden="true" className="w-ticket-rule" />
      <OrderItems items={order.items} compact={compact} />
      {!compact && (
        <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm">
          <PaymentNote order={order} />
          <span>
            {t("payable")} <Money amount={order.payableTotal} currency={order.currency} />
          </span>
        </div>
      )}
      <ServeControl order={order} afterAction={afterAction} />
      {onDetail && (
        <ActionButton onClick={onDetail} className="self-start">
          {t("detail")}
        </ActionButton>
      )}
    </article>
  );
}

/**
 * The serve button, or, while an earlier serve command has no certain result, the way to ask for that result. Serving
 * again under a new key before that is known could only be refused or, worse, mislead.
 */
export function ServeControl({ order, afterAction }: Readonly<{ order: Order; afterAction?: () => unknown }>) {
  const t = useTranslations("waiter.order");
  const { actions } = useWaiter();
  const after = async (work: Promise<unknown>) => {
    await work;
    void afterAction?.();
  };

  const command = order.serveCommand;
  if (command) {
    const busy = actions.isBusy(intents.checkServe(order.id));
    return (
      <div role="status" className="flex flex-col items-start gap-2.5 rounded-xl border border-dashed border-line p-3 text-sm">
        <span>{t(command.status === "PENDING" ? "servePending" : "serveUnknown")}</span>
        <ActionButton
          aria-disabled={busy || undefined}
          onClick={busy ? undefined : () => void after(actions.checkServe(order, command.commandId))}
        >
          {busy ? t("checking") : t("checkServe")}
        </ActionButton>
      </div>
    );
  }
  if (!looksServable(order)) return null;
  const busy = actions.isBusy(intents.serve(order));
  return (
    <ActionButton
      look="primary"
      aria-disabled={busy || undefined}
      onClick={busy ? undefined : () => void after(actions.serve(order))}
      className="min-h-12 w-full text-base aria-disabled:opacity-60"
    >
      <LineIcon paths={CHECK_ICON} strokeWidth={2.5} className="size-5" />
      {busy ? t("serving") : t("serve")}
    </ActionButton>
  );
}
