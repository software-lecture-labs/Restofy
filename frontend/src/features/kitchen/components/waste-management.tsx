"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState, type SyntheticEvent } from "react";
import { ActionButton } from "@/shared/components/ui/action-button";
import { EmptyState } from "@/shared/components/ui/empty-state";
import { Pagination } from "@/shared/components/ui/pagination";
import { ProblemNotice } from "@/shared/components/ui/problem-notice";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { listCatalog, listWaste, recordWaste } from "../api/kitchen-api";
import { useKitchenResource } from "../hooks/use-kitchen-resource";
import { businessDayRange } from "../model/business-day";
import type { CatalogProduct, WasteReason } from "../model/types";
import { useCommandProblemText, useKitchen } from "./kitchen-context";

const reasons: readonly WasteReason[] = ["WRONG_PREPARATION", "SPOILAGE", "DAMAGE", "CANCELLATION_WASTE", "OTHER"];

/** Manual portions only. A waste record never changes Menu availability or a stock balance. */
export function WasteManagement({ timeZone }: Readonly<{ timeZone: string }>) {
  const t = useTranslations("kitchen.waste");
  const format = useFormatter();
  const { canAct, commands, notify } = useKitchen();
  const problemText = useCommandProblemText();
  const [search, setSearch] = useState("");
  const [productQuery, setProductQuery] = useState("");
  const [catalogPage, setCatalogPage] = useState(0);
  const [selected, setSelected] = useState<CatalogProduct | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [reason, setReason] = useState<WasteReason>("WRONG_PREPARATION");
  const [description, setDescription] = useState("");
  const [date, setDate] = useState("");
  const [filterDate, setFilterDate] = useState("");
  const [page, setPage] = useState(0);
  const catalog = useKitchenResource(`catalog:${productQuery}:${catalogPage}`, () => listCatalog(catalogPage, undefined, productQuery || undefined));
  const records = useKitchenResource(`waste:${selected?.productId ?? "all"}:${timeZone}:${filterDate}:${page}`, () => {
    const range = filterDate ? businessDayRange(filterDate, timeZone) : undefined;
    return listWaste(page, selected?.productId, range?.from, range?.to);
  });
  const command = selected ? `waste:${selected.productId}:${quantity}:${reason}:${description.trim()}` : "";
  const busy = selected !== null && commands.running(command);

  const submit = async (event: SyntheticEvent<HTMLFormElement, SubmitEvent>) => {
    event.preventDefault();
    if (!selected || !Number.isInteger(quantity) || quantity < 1 || quantity > 10_000 || busy) return;
    const result = await commands.run(command, (key) => recordWaste(selected.productId, quantity, reason, description, key));
    if (result.ok) {
      notify(t("saved"));
      setDescription("");
      void records.reload();
    } else notify(problemText(result.problem), "problem");
  };

  return <section className="flex flex-col gap-5" aria-label={t("title")}>
    {canAct && <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-4">
      <h2 className="text-lg font-semibold">{t("new")}</h2>
      <div className="flex flex-wrap items-end gap-2"><label className="min-w-48 flex-1 text-sm font-semibold">{t("productSearch")}
        <input value={search} minLength={2} maxLength={50} onChange={(event) => setSearch(event.target.value)} className="mt-1 block h-11 w-full rounded-xl border border-line bg-surface-muted px-3 text-base text-fg focus:outline-2 focus:outline-brand-text" />
      </label><ActionButton type="button" onClick={() => { setProductQuery(search.trim()); setCatalogPage(0); }}>{t("search")}</ActionButton></div>
      {catalog.problem && <ProblemNotice problem={catalog.problem} onRetry={() => void catalog.reload()} />}
      {!catalog.value && !catalog.problem && <Skeleton className="h-12 rounded-xl" />}
      <label className="text-sm font-semibold">{t("product")}
        <select required value={selected?.productId ?? ""} onChange={(event) => setSelected(catalog.value?.content.find((item) => item.productId === event.target.value) ?? null)} className="mt-1 block h-11 w-full rounded-xl border border-line bg-surface-muted px-3 text-base text-fg focus:outline-2 focus:outline-brand-text">
          <option value="">{t("chooseProduct")}</option>{catalog.value?.content.map((item) => <option key={item.productId} value={item.productId}>{item.productName}</option>)}
        </select>
      </label>
      {catalog.value && catalog.value.totalPages > 1 && <Pagination page={catalogPage} pages={catalog.value.totalPages} summary={t("productCount", { count: catalog.value.totalElements })} onChange={setCatalogPage} />}
      <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm font-semibold">{t("quantity")}
        <input required type="number" min={1} max={10000} step={1} value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} className="mt-1 block h-11 w-full rounded-xl border border-line bg-surface-muted px-3 text-base text-fg focus:outline-2 focus:outline-brand-text" />
      </label><label className="text-sm font-semibold">{t("reason")}
        <select value={reason} onChange={(event) => setReason(event.target.value as WasteReason)} className="mt-1 block h-11 w-full rounded-xl border border-line bg-surface-muted px-3 text-base text-fg focus:outline-2 focus:outline-brand-text">{reasons.map((code) => <option key={code} value={code}>{t(`reasons.${code}`)}</option>)}</select>
      </label></div>
      <label className="text-sm font-semibold">{t("description")}
        <textarea maxLength={500} value={description} onChange={(event) => setDescription(event.target.value)} className="mt-1 block min-h-24 w-full rounded-xl border border-line bg-surface-muted px-3 py-2 text-base text-fg focus:outline-2 focus:outline-brand-text" />
      </label>
      <ActionButton type="submit" look="primary" disabled={busy || commands.waitSeconds > 0 || !selected} className="self-start">{busy ? t("saving") : t("save")}</ActionButton>
    </form>}
    <div className="flex flex-wrap items-end justify-between gap-3"><h2 className="text-lg font-semibold">{t("history")}</h2>
      <div className="flex flex-wrap items-end gap-2"><label className="text-sm font-semibold">{t("date")}
        <input type="date" value={date} onChange={(event) => setDate(event.target.value)} className="mt-1 block h-11 rounded-xl border border-line bg-surface px-3 text-base text-fg focus:outline-2 focus:outline-brand-text" />
      </label><ActionButton onClick={() => { setFilterDate(date); setPage(0); }}>{t("filter")}</ActionButton><ActionButton onClick={() => void records.reload()}>{t("refresh")}</ActionButton></div>
    </div>
    {records.problem && <ProblemNotice problem={records.problem} onRetry={() => void records.reload()} />}
    {!records.value && !records.problem && <Skeleton className="h-24 rounded-2xl" />}
    {records.value?.content.length === 0 && <EmptyState text={t("empty")} />}
    <ul className="flex flex-col gap-2">{records.value?.content.map((item) => <li key={item.id} className="rounded-2xl border border-line bg-surface p-4">
      <p className="font-semibold">{item.productName ?? selected?.productName ?? item.productId} · {t("portions", { count: item.quantity })}</p>
      <p className="text-sm text-fg-muted">{t(`reasons.${item.reasonCode}`)} · <time dateTime={item.recordedAt}>{format.dateTime(new Date(item.recordedAt), { dateStyle: "medium", timeStyle: "short", timeZone })}</time></p>
      {item.description && <p className="mt-1">{item.description}</p>}
      <p className="mt-1 text-xs text-fg-muted">{t("recordedBy", { id: item.recordedByUserId })}</p>
    </li>)}</ul>
    {records.value && records.value.totalPages > 1 && <Pagination page={page} pages={records.value.totalPages} summary={t("count", { count: records.value.totalElements })} onChange={setPage} />}
  </section>;
}
