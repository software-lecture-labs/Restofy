"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { ActionButton } from "@/shared/components/ui/action-button";
import { EmptyState } from "@/shared/components/ui/empty-state";
import { Pagination } from "@/shared/components/ui/pagination";
import { ProblemNotice } from "@/shared/components/ui/problem-notice";
import { SegmentedControl } from "@/shared/components/ui/segmented-control";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { listPendingCancellations } from "../api/kitchen-api";
import { useKitchenResource } from "../hooks/use-kitchen-resource";
import { OrderDetailPanel } from "./order-detail-panel";

type Scope = "ALL" | "FULL" | "PARTIAL";

export function PendingCancellations() {
  const t = useTranslations("kitchen.pending");
  const format = useFormatter();
  const [scope, setScope] = useState<Scope>("ALL");
  const [page, setPage] = useState(0);
  const [opened, setOpened] = useState<string | null>(null);
  const pending = useKitchenResource(`${scope}:${page}`, () => listPendingCancellations(page, scope === "ALL" ? undefined : scope));
  const list = pending.value;
  const lastPage = list ? Math.max(0, list.totalPages - 1) : page;
  if (page > lastPage) {
    setPage(lastPage);
    setOpened(null);
  }

  return <section className="flex flex-col gap-4" aria-label={t("title")}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <SegmentedControl label={t("filter")} value={scope} onChange={(next) => { setScope(next); setPage(0); setOpened(null); }}
        options={(["ALL", "FULL", "PARTIAL"] as const).map((value) => ({ value, label: t(`scope.${value}`) }))} />
      <ActionButton disabled={pending.busy} onClick={() => void pending.reload()}>{t("refresh")}</ActionButton>
    </div>
    {list && <output className="rounded-2xl border border-line bg-surface-muted px-4 py-3 font-semibold">{t("count", { count: list.totalElements })}</output>}
    {pending.problem && <ProblemNotice problem={pending.problem} onRetry={() => void pending.reload()} />}
    {!list && !pending.problem && <Skeleton className="h-24 rounded-2xl" />}
    {list?.content.length === 0 && <EmptyState text={t("empty")} />}
    <ul className="flex flex-col gap-3">
      {list?.content.map((request) => <li key={request.cancellationId} className="rounded-2xl border border-line bg-surface p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">{t("order", { number: request.orderNumber, table: request.tableNumber })}</h2>
            <p className="text-sm text-fg-muted">{t(`scope.${request.scope}`)} · <time dateTime={request.requestedAt}>{format.dateTime(new Date(request.requestedAt), { dateStyle: "medium", timeStyle: "short" })}</time></p>
            <p className="text-sm text-fg-muted">{t("awaiting")}</p>
          </div>
          <ActionButton aria-expanded={opened === request.cancellationId} onClick={() => setOpened(opened === request.cancellationId ? null : request.cancellationId)}>{t("details")}</ActionButton>
        </div>
        {opened === request.cancellationId && <div className="mt-4 border-t border-line pt-4"><OrderDetailPanel orderId={request.orderId} onChanged={() => void pending.reload()} /></div>}
      </li>)}
    </ul>
    {list && list.totalPages > 1 && <Pagination page={page} pages={list.totalPages} summary={t("count", { count: list.totalElements })} onChange={(next) => { setPage(next); setOpened(null); }} />}
  </section>;
}
