"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { ActionButton } from "@/shared/components/ui/action-button";
import { EmptyState } from "@/shared/components/ui/empty-state";
import { Pagination } from "@/shared/components/ui/pagination";
import { ProblemNotice } from "@/shared/components/ui/problem-notice";
import { SegmentedControl } from "@/shared/components/ui/segmented-control";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { REFRESH_MS, useKitchenOrders } from "../hooks/use-kitchen-orders";
import type { KitchenStatusFilter } from "../model/types";
import { OrderCard } from "./order-card";

const filters: readonly KitchenStatusFilter[] = ["ACTIVE", "WAITING", "PREPARING", "READY", "CANCELLED"];

/**
 * The kitchen queue by state, oldest order first. The open queues read themselves again while they are shown; the
 * ready and cancelled orders are the history and are read when asked for.
 */
export function OrderBoard() {
  const t = useTranslations("kitchen.queue");
  const tf = useTranslations("kitchen.filters");
  const [filter, setFilter] = useState<KitchenStatusFilter>("ACTIVE");
  const [page, setPage] = useState(0);
  const [opened, setOpened] = useState<string | null>(null);
  const queue = useKitchenOrders(filter, page);
  const list = queue.page;

  const choose = (next: KitchenStatusFilter) => {
    setFilter(next);
    setPage(0);
    setOpened(null);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          label={tf("label")}
          value={filter}
          onChange={choose}
          options={filters.map((value) => ({ value, label: tf(value) }))}
          className="*:whitespace-nowrap max-lg:w-full max-sm:flex-wrap"
        />
        <div className="flex flex-wrap items-center gap-3">
          {queue.live && <p className="text-sm text-fg-muted">{t("auto", { seconds: REFRESH_MS / 1000 })}</p>}
          <ActionButton aria-disabled={queue.busy || undefined} onClick={queue.busy ? undefined : () => void queue.reload()}>
            {queue.busy ? t("refreshing") : t("refresh")}
          </ActionButton>
        </div>
      </div>

      <output className="sr-only">{list ? t("summary", { count: list.totalElements }) : t("loading")}</output>
      {queue.problem && <ProblemNotice problem={queue.problem} onRetry={() => void queue.reload()} />}

      {!list && !queue.problem && (
        <div aria-hidden="true" className="flex flex-col gap-3">
          <Skeleton className="h-24 rounded-[20px]" />
          <Skeleton className="h-24 rounded-[20px]" />
          <Skeleton className="h-24 rounded-[20px]" />
        </div>
      )}

      {list?.content.length === 0 && <EmptyState text={t(`empty.${filter}`)} />}

      {list?.content.length ? (
        <ul className="flex flex-col gap-3">
          {list.content.map((order) => (
            <OrderCard
              key={order.orderId}
              order={order}
              expanded={opened === order.orderId}
              onToggle={() => setOpened(opened === order.orderId ? null : order.orderId)}
              onChanged={() => void queue.reload()}
            />
          ))}
        </ul>
      ) : null}

      {list && list.totalPages > 1 && (
        <Pagination
          page={page}
          pages={list.totalPages}
          summary={t("summary", { count: list.totalElements })}
          onChange={(next) => {
            setPage(next);
            setOpened(null);
          }}
        />
      )}
    </div>
  );
}
