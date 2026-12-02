"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { ActionButton } from "@/shared/components/ui/action-button";
import { ConfirmDialog } from "@/shared/components/ui/confirm-dialog";
import { EmptyState } from "@/shared/components/ui/empty-state";
import { Pagination } from "@/shared/components/ui/pagination";
import { ProblemNotice } from "@/shared/components/ui/problem-notice";
import { SegmentedControl } from "@/shared/components/ui/segmented-control";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { StatusDot } from "@/shared/components/ui/status-dot";
import { useAvailabilityChange } from "../hooks/use-availability-change";
import { useClosedProducts } from "../hooks/use-closed-products";
import { closedStatuses, type ClosedProduct, type ClosedStatus } from "../model/types";
import { useKitchen } from "./kitchen-context";

type Filter = "ALL" | ClosedStatus;

/** The products the kitchen has taken off sale, as the Menu service reports them, newest closing first. */
export function ClosedProducts() {
  const t = useTranslations("kitchen.products");
  const [filter, setFilter] = useState<Filter>("ALL");
  const [page, setPage] = useState(0);
  const products = useClosedProducts(page, filter === "ALL" ? undefined : filter);
  const { busy, problem, reload } = products;
  const list = products.page;

  const choose = (next: Filter) => {
    setFilter(next);
    setPage(0);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          label={t("filter")}
          value={filter}
          onChange={choose}
          options={(["ALL", ...closedStatuses] as const).map((value) => ({ value, label: t(`filters.${value}`) }))}
          className="*:whitespace-nowrap max-sm:w-full max-sm:flex-wrap"
        />
        <ActionButton aria-disabled={busy || undefined} onClick={busy ? undefined : () => void reload()}>
          {busy ? t("refreshing") : t("refresh")}
        </ActionButton>
      </div>

      <output className="sr-only">{statusText(t, busy, list?.totalElements)}</output>
      {problem && <ProblemNotice problem={problem} onRetry={() => void reload()} />}

      {!list && !problem && (
        <div aria-hidden="true" className="flex flex-col gap-2.5">
          <Skeleton className="h-20 rounded-[20px]" />
          <Skeleton className="h-20 rounded-[20px]" />
        </div>
      )}

      {list?.content.length === 0 && <EmptyState text={t("empty")} />}

      {list?.content.length ? (
        <ul className="grid gap-3 md:grid-cols-2">
          {list.content.map((product) => (
            <ProductCard key={product.productId} product={product} onChanged={() => void reload()} />
          ))}
        </ul>
      ) : null}

      {list && list.totalPages > 1 && (
        <Pagination
          page={page}
          pages={list.totalPages}
          summary={t("summary", { count: list.totalElements })}
          onChange={setPage}
        />
      )}
    </div>
  );
}

function statusText(t: ReturnType<typeof useTranslations<"kitchen.products">>, busy: boolean, count?: number): string {
  if (busy || count === undefined) return t("loading");
  return t("summary", { count });
}

function ProductCard({ product, onChanged }: Readonly<{ product: ClosedProduct; onChanged: () => void }>) {
  const t = useTranslations("kitchen.products");
  const format = useFormatter();
  const { canAct, commands } = useKitchen();
  const availability = useAvailabilityChange();
  const [asking, setAsking] = useState(false);
  const name = product.productName ?? t("unnamed");
  const reopen = { status: "AVAILABLE", expectedVersion: product.version } as const;
  const busy = availability.running(product.productId, reopen);

  return (
    <li className="flex flex-col gap-2.5 rounded-[20px] border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="text-lg font-semibold">{name}</h2>
        <span className="inline-flex items-center gap-2 rounded-full border border-line px-2.5 py-1 text-sm font-semibold">
          <StatusDot shape={product.status === "OUT_OF_STOCK" ? "outline" : "dashed"} />
          {t(`filters.${product.status}`)}
        </span>
      </div>
      {(product.reasonCode || product.reasonText) && (
        <p className="text-fg-muted">{[product.reasonText, product.reasonCode].filter(Boolean).join(" · ")}</p>
      )}
      {product.changedAt && (
        <p className="text-sm text-fg-muted">
          {t("closedAt", { time: format.dateTime(new Date(product.changedAt), { dateStyle: "medium", timeStyle: "short" }) })}
        </p>
      )}
      {product.published === false && <p className="text-sm text-fg-muted">{t("unpublished")}</p>}
      {canAct && (
        <div>
          <ActionButton
            look="primary"
            aria-disabled={busy || commands.waitSeconds > 0 || undefined}
            onClick={busy || commands.waitSeconds > 0 ? undefined : () => setAsking(true)}
            className="aria-disabled:opacity-60"
          >
            {busy ? t("reopening") : t("reopen")}
          </ActionButton>
        </div>
      )}
      {asking && (
        <ConfirmDialog
          title={t("reopenTitle", { name })}
          text={t("reopenText")}
          confirmLabel={t("reopen")}
          cancelLabel={t("cancel")}
          onConfirm={async () => {
            const result = await availability.change(product.productId, name, reopen);
            if (result.ok || result.problem.kind === "conflict" || result.problem.kind === "notFound") onChanged();
          }}
          onClose={() => setAsking(false)}
        />
      )}
    </li>
  );
}
