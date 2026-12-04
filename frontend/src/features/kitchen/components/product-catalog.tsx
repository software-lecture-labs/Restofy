"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { ActionButton } from "@/shared/components/ui/action-button";
import { EmptyState } from "@/shared/components/ui/empty-state";
import { Pagination } from "@/shared/components/ui/pagination";
import { ProblemNotice } from "@/shared/components/ui/problem-notice";
import { SegmentedControl } from "@/shared/components/ui/segmented-control";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { listCatalog } from "../api/kitchen-api";
import { useKitchenResource } from "../hooks/use-kitchen-resource";
import type { AvailabilityStatus, CatalogProduct } from "../model/types";
import { AvailabilityDialog } from "./availability-dialog";
import { useKitchen } from "./kitchen-context";

type Filter = "ALL" | AvailabilityStatus;

export function ProductCatalog() {
  const t = useTranslations("kitchen.catalog");
  const format = useFormatter();
  const { canAct } = useKitchen();
  const [filter, setFilter] = useState<Filter>("ALL");
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<CatalogProduct | null>(null);
  const products = useKitchenResource(`${filter}:${name}:${page}`, () => listCatalog(page, filter === "ALL" ? undefined : filter, name || undefined));
  const list = products.value;
  // Reopening the last product of the last page removes that page: show the last page that still exists.
  const lastPage = list ? Math.max(0, list.totalPages - 1) : page;
  if (page > lastPage) setPage(lastPage);

  return <section className="flex flex-col gap-4" aria-label={t("title")}>
    <div className="flex flex-wrap items-end gap-3">
      <form className="flex min-w-0 flex-1 flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); setName(search.trim()); setPage(0); }}>
        <label className="min-w-48 flex-1 text-sm font-semibold">{t("search")}
          <input value={search} minLength={2} maxLength={50} onChange={(event) => setSearch(event.target.value)} className="mt-1 block h-11 w-full rounded-xl border border-line bg-surface px-3 text-base text-fg focus:outline-2 focus:outline-brand-text" />
        </label>
        <ActionButton type="submit">{t("apply")}</ActionButton>
      </form>
      <ActionButton disabled={products.busy} onClick={() => void products.reload()}>{t("refresh")}</ActionButton>
    </div>
    <SegmentedControl label={t("filter")} value={filter} onChange={(next) => { setFilter(next); setPage(0); }}
      options={(["ALL", "AVAILABLE", "OUT_OF_STOCK", "TEMPORARILY_CLOSED"] as const).map((value) => ({ value, label: t(`status.${value}`) }))} />
    {products.problem && <ProblemNotice problem={products.problem} onRetry={() => void products.reload()} />}
    {!list && !products.problem && <Skeleton className="h-24 rounded-2xl" />}
    {list?.content.length === 0 && <EmptyState text={t("empty")} />}
    {list && <output className="sr-only">{t("count", { count: list.totalElements })}</output>}
    <ul className="grid gap-3 md:grid-cols-2">
      {list?.content.map((product) => <li key={product.productId} className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4">
        <div className="flex flex-wrap items-start justify-between gap-2"><h2 className="text-lg font-semibold">{product.productName}</h2><span className="rounded-full border border-line px-3 py-1 text-sm">{t(`status.${product.status}`)}</span></div>
        {product.published === false && <p className="text-sm text-fg-muted">{t("unpublished")}</p>}
        {(product.reasonCode || product.reasonText) && <p className="text-sm text-fg-muted">{[product.reasonText, product.reasonCode].filter(Boolean).join(" · ")}</p>}
        {product.status !== "AVAILABLE" && <p className="text-sm text-fg-muted"><time dateTime={product.changedAt}>{t("changedAt", { time: format.dateTime(new Date(product.changedAt), { dateStyle: "medium", timeStyle: "short" }) })}</time></p>}
        {canAct && <ActionButton className="self-start" onClick={() => setSelected(product)}>{t("manage")}</ActionButton>}
      </li>)}
    </ul>
    {list && list.totalPages > 1 && <Pagination page={page} pages={list.totalPages} summary={t("count", { count: list.totalElements })} onChange={setPage} />}
    {selected && <AvailabilityDialog productId={selected.productId} productName={selected.productName} onClose={() => setSelected(null)} onChanged={() => void products.reload()} />}
  </section>;
}
