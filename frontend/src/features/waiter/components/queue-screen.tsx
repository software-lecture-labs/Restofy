"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { EmptyState } from "@/shared/components/ui/empty-state";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { useNow } from "../hooks/use-now";
import { OrderCard } from "./order-card";
import { OrderDetailDialog } from "./order-detail-dialog";
import { useWaiter } from "./waiter-context";

/**
 * Ready orders nobody has served yet, the one that has waited longest first. Served orders leave this list; Kitchen
 * keeps them READY, and the orders page still shows them under "ready".
 */
export function WaiterQueueScreen() {
  const t = useTranslations("waiter.queue");
  const { board } = useWaiter();
  const now = useNow();
  const [detailId, setDetailId] = useState<string | null>(null);
  const orders = board.awaitingDelivery;

  return (
    <section aria-labelledby="waiter-queue-title" className="flex flex-col gap-4">
      <h2 id="waiter-queue-title" className="w-display text-2xl font-extrabold">
        {t("title")}
      </h2>
      {orders === null && !board.problem && <Skeleton className="h-40 rounded-2xl" />}
      {orders?.length === 0 && <EmptyState text={t("none")} />}
      {orders !== null && orders.length > 0 && (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] gap-3">
          {orders.map((order) => (
            <li key={order.id} className="grid">
              <OrderCard order={order} now={now} showTable onDetail={() => setDetailId(order.id)} />
            </li>
          ))}
        </ul>
      )}
      {detailId !== null && <OrderDetailDialog orderId={detailId} onClose={() => setDetailId(null)} />}
    </section>
  );
}
