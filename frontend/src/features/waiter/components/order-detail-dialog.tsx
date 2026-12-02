"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { ActionButton } from "@/shared/components/ui/action-button";
import { Dialog } from "@/shared/components/ui/dialog";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { readOrder } from "../api/waiter-api";
import { useTableTitle } from "../hooks/use-table-title";
import { useWaiterProblemText } from "../hooks/use-waiter-problem-text";
import { isKnownReasonCode, waiterProblemOf, type WaiterProblem } from "../model/problems";
import type { Cancellation, Order } from "../model/types";
import { BusinessTag, Money, OrderItems, PaymentNote, PreparationTag } from "./order-parts";
import { ServeControl } from "./order-card";

type Loaded = Readonly<{ order: Order; problem?: undefined } | { order?: undefined; problem: WaiterProblem }>;

/** One order in full, read when it opens: its items, totals, kitchen and payment state, and every cancellation. */
export function OrderDetailDialog({ orderId, onClose }: Readonly<{ orderId: string; onClose: () => void }>) {
  const t = useTranslations("waiter.detail");
  const textOf = useWaiterProblemText();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    readOrder(orderId).then(
      (order) => active && setLoaded({ order }),
      (error: unknown) => active && setLoaded({ problem: waiterProblemOf(error) }),
    );
    return () => {
      active = false;
    };
  }, [orderId, attempt]);

  const order = loaded?.order;
  return (
    <Dialog title={order ? t("title", { number: order.orderNumber }) : t("loading")} onClose={onClose}>
      {loaded === null && (
        <output className="flex flex-col gap-2" aria-label={t("loading")}>
          <Skeleton className="h-6 w-1/2 rounded" />
          <Skeleton className="h-24 rounded-2xl" />
        </output>
      )}
      {loaded?.problem && (
        <div role="alert" className="flex flex-col gap-3">
          <p>{textOf(loaded.problem)}</p>
          <ActionButton
            onClick={() => {
              setLoaded(null);
              setAttempt((value) => value + 1);
            }}
            className="self-start"
          >
            {t("retry")}
          </ActionButton>
        </div>
      )}
      {loaded && !loaded.problem && (
        <OrderDetail order={loaded.order} afterAction={() => setAttempt((value) => value + 1)} />
      )}
      <ActionButton onClick={onClose} className="mt-4 w-full">
        {t("close")}
      </ActionButton>
    </Dialog>
  );
}

function OrderDetail({ order, afterAction }: Readonly<{ order: Order; afterAction: () => void }>) {
  const t = useTranslations("waiter.detail");
  const format = useFormatter();
  const titleOf = useTableTitle();
  const time = (instant: string | null | undefined) =>
    instant ? format.dateTime(new Date(instant), { hour: "2-digit", minute: "2-digit" }) : "—";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-1.5">
        <BusinessTag order={order} />
        <PreparationTag order={order} />
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
        <dt className="text-fg-muted">{t("table")}</dt>
        <dd>
          {titleOf(order.table)}
          {!order.session.current && <span className="text-fg-muted"> · {t("pastSession")}</span>}
        </dd>
        <dt className="text-fg-muted">{t("accepted")}</dt>
        <dd>{time(order.acceptedAt)}</dd>
        <dt className="text-fg-muted">{t("ready")}</dt>
        <dd>{time(order.preparation?.readyAt)}</dd>
        <dt className="text-fg-muted">{t("served")}</dt>
        <dd>{time(order.servedAt)}</dd>
        <dt className="text-fg-muted">{t("payment")}</dt>
        <dd>
          <PaymentNote order={order} />
        </dd>
        {order.preparation?.asOf && (
          <>
            <dt className="text-fg-muted">{t("kitchenAsOf")}</dt>
            <dd>{time(order.preparation.asOf)}</dd>
          </>
        )}
      </dl>
      <OrderItems items={order.items} />
      <dl className="grid grid-cols-2 gap-y-1 border-t border-line pt-3 text-sm">
        <dt className="text-fg-muted">{t("original")}</dt>
        <dd className="text-end">
          <Money amount={order.originalGrossTotal} currency={order.currency} />
        </dd>
        {(order.cancelledGrossTotal ?? 0) > 0 && (
          <>
            <dt className="text-fg-muted">{t("cancelledTotal")}</dt>
            <dd className="text-end text-danger">
              −<Money amount={order.cancelledGrossTotal} currency={order.currency} />
            </dd>
          </>
        )}
        <dt className="font-bold">{t("payable")}</dt>
        <dd className="text-end font-bold">
          <Money amount={order.payableTotal} currency={order.currency} />
        </dd>
      </dl>
      {order.cancellations.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="text-xs font-bold tracking-[0.06em] text-fg-muted uppercase">{t("cancellations")}</h3>
          <ul className="flex flex-col gap-2">
            {order.cancellations.map((cancellation) => (
              <li key={cancellation.id}>
                <CancellationNote cancellation={cancellation} order={order} />
              </li>
            ))}
          </ul>
        </section>
      )}
      <ServeControl order={order} afterAction={afterAction} />
    </div>
  );
}

function CancellationNote({ cancellation, order }: Readonly<{ cancellation: Cancellation; order: Order }>) {
  const t = useTranslations("waiter.detail.cancellation");
  const names = new Map(order.items.map((item) => [item.id, item.productName]));
  const reasons = cancellation.reasonCodes.map((code) =>
    isKnownReasonCode(code) ? t(`reasons.${code}`) : t("reasons.other"),
  );
  return (
    <div className="rounded-2xl border border-line p-3 text-sm">
      <p className="font-semibold">
        {t(`status.${cancellation.status}`)} · {t(`source.${cancellation.source}`)}
      </p>
      {reasons.length > 0 && <p>{reasons.join(", ")}</p>}
      {cancellation.reasonText && <p className="break-words italic text-fg-muted">“{cancellation.reasonText}”</p>}
      {cancellation.items.length > 0 && (
        <p className="text-fg-muted">
          {cancellation.items
            .map(({ orderItemId, quantity }) => t("item", { quantity, name: names.get(orderItemId) ?? "?" }))
            .join(", ")}
        </p>
      )}
    </div>
  );
}
