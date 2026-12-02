"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { ActionButton } from "@/shared/components/ui/action-button";
import { ProblemNotice } from "@/shared/components/ui/problem-notice";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { useOrderDetail } from "../hooks/use-order-detail";
import type { KitchenOrderDetail, KitchenOrderItem, KitchenOrderStatus } from "../model/types";
import { AvailabilityDialog } from "./availability-dialog";
import { CancellationSection } from "./cancellation-section";
import { useKitchen, useReasonName } from "./kitchen-context";

type OrderDetailPanelProps = Readonly<{
  orderId: string;
  /** The state the queue shows; when it changes, the opened order is read again. */
  status?: KitchenOrderStatus;
  onChanged: () => void;
}>;

/** What the kitchen has to prepare for one order, its times and its cancellation requests. */
export function OrderDetailPanel({ orderId, status, onChanged }: OrderDetailPanelProps) {
  const t = useTranslations("kitchen.detail");
  const order = useOrderDetail(orderId);
  const { reload } = order;
  const shown = useRef(status);

  useEffect(() => {
    if (shown.current === status) return;
    shown.current = status;
    void reload();
  }, [status, reload]);

  if (!order.detail) {
    if (order.problem) return <ProblemNotice problem={order.problem} onRetry={() => void reload()} />;
    return (
      <output className="flex flex-col gap-2.5" aria-label={t("loading")}>
        <Skeleton className="h-5 w-48 rounded-md" />
        <Skeleton className="h-16 rounded-2xl" />
        <Skeleton className="h-16 rounded-2xl" />
      </output>
    );
  }

  const changed = () => {
    void reload();
    onChanged();
  };

  return (
    <div className="flex flex-col gap-5">
      {order.problem && <ProblemNotice problem={order.problem} onRetry={() => void reload()} />}
      <Times detail={order.detail} />
      <Items items={order.detail.items} />
      <CancellationSection
        detail={order.detail}
        requests={order.requests}
        confirmations={order.confirmations}
        problem={order.historyProblem}
        onChanged={changed}
        onRetry={() => void reload()}
      />
      <div>
        <ActionButton aria-disabled={order.busy || undefined} onClick={order.busy ? undefined : () => void reload()}>
          {order.busy ? t("refreshing") : t("refresh")}
        </ActionButton>
      </div>
    </div>
  );
}

function Times({ detail }: Readonly<{ detail: KitchenOrderDetail }>) {
  const t = useTranslations("kitchen.detail");
  const reasonName = useReasonName();
  const format = useFormatter();
  const moments = [
    ["received", detail.receivedAt],
    ["started", detail.startedAt],
    ["ready", detail.readyAt],
    ["cancelled", detail.cancelledAt],
  ] as const;

  return (
    <dl className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-3">
      {moments
        .filter(([, at]) => at !== null)
        .map(([key, at]) => (
          <div key={key} className="rounded-2xl bg-surface-muted px-3.5 py-2.5">
            <dt className="text-sm text-fg-muted">{t(`times.${key}`)}</dt>
            <dd className="font-semibold">
              <time dateTime={at!}>{format.dateTime(new Date(at!), { timeStyle: "short" })}</time>
            </dd>
          </div>
        ))}
      {detail.cancellationReason && (
        <div className="rounded-2xl bg-surface-muted px-3.5 py-2.5">
          <dt className="text-sm text-fg-muted">{t("cancellationReason")}</dt>
          <dd className="font-semibold">{reasonName(detail.cancellationReason)}</dd>
        </div>
      )}
    </dl>
  );
}


function Items({ items }: Readonly<{ items: readonly KitchenOrderItem[] }>) {
  const t = useTranslations("kitchen.detail");
  const { canAct } = useKitchen();
  const [closing, setClosing] = useState<KitchenOrderItem | null>(null);

  return (
    <section aria-label={t("items")}>
      <h3 className="mb-2.5 text-sm font-semibold tracking-wide text-fg-muted uppercase">{t("items")}</h3>
      <ul className="flex flex-col gap-2.5">
        {items.map((item) => (
          <li key={item.orderItemId} className="rounded-2xl border border-line px-4 py-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <p className="text-lg font-semibold">
                <span className="me-1.5 text-brand-text">{t("quantity", { count: item.quantity })}</span>
                {item.productName}
              </p>
              {canAct && <ActionButton onClick={() => setClosing(item)}>{t("closeProduct")}</ActionButton>}
            </div>
            <ItemNotes item={item} />
          </li>
        ))}
      </ul>
      {closing && (
        <AvailabilityDialog
          productId={closing.productId}
          productName={closing.productName}
          onClose={() => setClosing(null)}
        />
      )}
    </section>
  );
}

/** Additions, removals and the guest's note, each in its own box so that none is missed at a glance. */
function ItemNotes({ item }: Readonly<{ item: KitchenOrderItem }>) {
  const t = useTranslations("kitchen.detail");
  const added = item.options.filter(({ action }) => action === "ADD");
  const removed = item.options.filter(({ action }) => action === "REMOVE");
  if (added.length === 0 && removed.length === 0 && !item.note) return null;

  return (
    <div className="mt-2.5 flex flex-col gap-2">
      {removed.length > 0 && (
        <p className="rounded-xl border border-danger px-3 py-2">
          <span className="font-semibold text-danger">{t("without")}: </span>
          {removed.map((option) => optionText(t, option)).join(", ")}
        </p>
      )}
      {added.length > 0 && (
        <p className="rounded-xl border border-brand px-3 py-2">
          <span className="font-semibold text-brand-text">{t("with")}: </span>
          {added.map((option) => optionText(t, option)).join(", ")}
        </p>
      )}
      {item.note && (
        <p className="rounded-xl bg-surface-muted px-3 py-2">
          <span className="font-semibold">{t("note")}: </span>
          {item.note}
        </p>
      )}
    </div>
  );
}

function optionText(
  t: ReturnType<typeof useTranslations<"kitchen.detail">>,
  { name, quantity, note }: KitchenOrderItem["options"][number],
): string {
  const named = quantity > 1 ? t("optionQuantity", { count: quantity, name }) : name;
  return note ? t("optionNote", { option: named, note }) : named;
}
