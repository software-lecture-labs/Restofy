"use client";

import { useFormatter, useNow, useTranslations } from "next-intl";
import { useId } from "react";
import { ActionButton } from "@/shared/components/ui/action-button";
import { markReady, startPreparation } from "../api/kitchen-api";
import type { KitchenOrderSummary } from "../model/types";
import { useCommandProblemText, useKitchen } from "./kitchen-context";
import { OrderDetailPanel } from "./order-detail-panel";
import { OrderStatus } from "./order-status";

type OrderCardProps = Readonly<{
  order: KitchenOrderSummary;
  expanded: boolean;
  onToggle: () => void;
  /** The order changed or may have changed: the queue is read again. */
  onChanged: () => void;
}>;

/** One order of the queue: where it goes, what state it is in, since when, and the next step of its preparation. */
export function OrderCard({ order, expanded, onToggle, onChanged }: OrderCardProps) {
  const t = useTranslations("kitchen.card");
  const format = useFormatter();
  const now = useNow({ updateInterval: 30_000 });
  const { canAct } = useKitchen();
  const panelId = useId();
  const received = new Date(order.receivedAt);

  return (
    <li
      className={`rounded-[20px] border bg-surface ${order.newArrival ? "border-brand shadow-brand" : "border-line"}`}
    >
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 p-4">
        <div className="min-w-0 flex-1 basis-52">
          <h2 className="text-lg leading-tight font-semibold">{t("table", { table: order.tableNumber })}</h2>
          <p className="mt-1 text-sm text-fg-muted">
            {t("order", { number: order.orderNumber })} · {t("items", { count: order.itemCount })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {order.newArrival && (
            <span className="rounded-full bg-brand px-2.5 py-1 text-xs font-bold tracking-wide text-brand-fg uppercase">
              {t("new")}
            </span>
          )}
          <OrderStatus status={order.status} />
        </div>

        <p className="basis-36 text-sm text-fg-muted">
          <time dateTime={order.receivedAt} title={format.dateTime(received, { dateStyle: "medium", timeStyle: "short" })}>
            {t("received", {
              time: format.dateTime(received, { timeStyle: "short" }),
              ago: format.relativeTime(received, now),
            })}
          </time>
        </p>

        <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:*:flex-1">
          {canAct && <PreparationButton order={order} onDone={onChanged} />}
          <ActionButton aria-expanded={expanded} aria-controls={panelId} onClick={onToggle}>
            {expanded ? t("hide") : t("show")}
          </ActionButton>
        </div>
      </div>

      {expanded && (
        <div id={panelId} className="border-t border-line p-4">
          <OrderDetailPanel orderId={order.orderId} status={order.status} onChanged={onChanged} />
        </div>
      )}
    </li>
  );
}

const steps = { WAITING: "start", PREPARING: "ready" } as const;

/** The one step the order can take now: start preparing a waiting order, or mark a prepared one ready. */
function PreparationButton({ order, onDone }: Readonly<{ order: KitchenOrderSummary; onDone: () => void }>) {
  const t = useTranslations("kitchen");
  const { commands, notify } = useKitchen();
  const problemText = useCommandProblemText();
  const step = order.status === "WAITING" || order.status === "PREPARING" ? steps[order.status] : null;
  if (!step) return null;

  const command = `${step}:${order.orderId}`;
  const busy = commands.running(command);
  const unusable = busy || commands.waitSeconds > 0;
  const names = { table: order.tableNumber, number: order.orderNumber };

  const act = async () => {
    const result = await commands.run(command, (key) =>
      step === "start" ? startPreparation(order.orderId, key) : markReady(order.orderId, key),
    );
    if (result.ok) {
      notify(t(step === "start" ? "done.started" : "done.ready", names));
      onDone();
      return;
    }
    notify(problemText(result.problem), "problem");
    if (result.problem.kind === "conflict" || result.problem.kind === "notFound") onDone();
  };

  return (
    <ActionButton
      look="primary"
      aria-disabled={unusable || undefined}
      onClick={unusable ? undefined : () => void act()}
      className="aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
    >
      {busy ? t("actions.working") : t(`actions.${step}`)}
    </ActionButton>
  );
}
