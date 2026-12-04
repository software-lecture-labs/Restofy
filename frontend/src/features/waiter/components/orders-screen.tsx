"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { ActionButton } from "@/shared/components/ui/action-button";
import { EmptyState } from "@/shared/components/ui/empty-state";
import { Pagination } from "@/shared/components/ui/pagination";
import { SegmentedControl } from "@/shared/components/ui/segmented-control";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { listOrders } from "../api/waiter-api";
import { useNow } from "../hooks/use-now";
import { usePage } from "../hooks/use-page";
import { useTableTitle } from "../hooks/use-table-title";
import { BOARD_INTERVAL } from "../hooks/use-waiter-board";
import { useWaiterProblemText } from "../hooks/use-waiter-problem-text";
import type { Order, OrderView, SessionScope } from "../model/types";
import { OrderCard, ServeControl } from "./order-card";
import { OrderDetailDialog } from "./order-detail-dialog";
import { BusinessTag, OrderItems, PaymentNote, PreparationTag } from "./order-parts";
import { TableSelect } from "./table-select";

const PAGE_SIZE = 20;
type ViewChoice = OrderView | "ALL";
const views: readonly ViewChoice[] = ["ACTIVE", "AWAITING_DELIVERY", "READY_HISTORY", "CANCELLED", "ALL"];

/** The orders of the restaurant by state, for one table or all, of the live sessions or with the past ones. */
export function WaiterOrdersScreen() {
  const t = useTranslations("waiter.orders");
  const textOf = useWaiterProblemText();
  const now = useNow();
  const [view, setView] = useState<ViewChoice>("ACTIVE");
  const [tableId, setTableId] = useState("");
  const [scope, setScope] = useState<SessionScope>("CURRENT");
  const [pageIndex, setPageIndex] = useState(0);
  const [detailId, setDetailId] = useState<string | null>(null);

  const query = {
    view: view === "ALL" ? undefined : view,
    tableId: tableId || undefined,
    sessionScope: scope,
    page: pageIndex,
    size: PAGE_SIZE,
  };
  const { page, problem, refresh } = usePage(() => listOrders(query), JSON.stringify(query), BOARD_INTERVAL);
  const choose = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setPageIndex(0);
  };

  return (
    <section aria-labelledby="waiter-orders-title" className="flex flex-col gap-4">
      <h2 id="waiter-orders-title" className="sr-only">
        {t("title")}
      </h2>
      <SegmentedControl
        label={t("viewLabel")}
        value={view}
        onChange={choose(setView)}
        options={views.map((value) => ({ value, label: t(`views.${value}`) }))}
        className="max-w-3xl"
      />
      <div className="flex flex-wrap items-end gap-3">
        <TableSelect value={tableId} onChange={choose(setTableId)} />
        <SegmentedControl
          label={t("scopeLabel")}
          value={scope}
          onChange={choose(setScope)}
          options={[
            { value: "CURRENT", label: t("scopes.CURRENT") },
            { value: "ALL", label: t("scopes.ALL") },
          ]}
        />
      </div>
      {problem && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger px-4 py-3">
          <p>{textOf(problem)}</p>
          <ActionButton onClick={() => void refresh()}>{t("retry")}</ActionButton>
        </div>
      )}
      {page === null && !problem && <Skeleton className="h-48 rounded-2xl" />}
      {page?.items.length === 0 && <EmptyState text={t("none")} />}
      {page !== null && page.items.length > 0 && (
        <>
          <OrdersTable orders={page.items} onDetail={setDetailId} afterAction={refresh} />
          <ul className="flex flex-col gap-3 md:hidden">
            {page.items.map((order) => (
              <li key={order.id}>
                <OrderCard
                  order={order}
                  now={now}
                  showTable
                  compact
                  onDetail={() => setDetailId(order.id)}
                  afterAction={refresh}
                />
              </li>
            ))}
          </ul>
          {page.totalPages > 1 && (
            <Pagination
              page={page.page}
              pages={page.totalPages}
              summary={t("summary", { count: page.totalElements })}
              onChange={setPageIndex}
            />
          )}
        </>
      )}
      {detailId !== null && (
        <OrderDetailDialog
          orderId={detailId}
          onClose={() => {
            setDetailId(null);
            void refresh();
          }}
        />
      )}
    </section>
  );
}

/** Large screens: one row per order. Small screens get the cards instead, as the columns would not fit. */
function OrdersTable({
  orders,
  onDetail,
  afterAction,
}: Readonly<{ orders: readonly Order[]; onDetail: (id: string) => void; afterAction: () => unknown }>) {
  const t = useTranslations("waiter.orders");
  const format = useFormatter();
  const titleOf = useTableTitle();
  return (
    <div className="hidden overflow-x-auto rounded-2xl border border-line md:block">
      <table className="w-full border-collapse text-start">
        <caption className="sr-only">{t("title")}</caption>
        <thead className="bg-surface-muted text-xs tracking-[0.06em] text-fg-muted uppercase">
          <tr>
            {(["order", "table", "items", "state", "payment", "time", "action"] as const).map((column) => (
              <th key={column} scope="col" className="px-4 py-3 text-start font-bold">
                {column === "action" ? <span className="sr-only">{t("columns.action")}</span> : t(`columns.${column}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
            <tr key={order.id} className="border-t border-line align-top">
              <th scope="row" className="px-4 py-3 text-start font-bold whitespace-nowrap">
                {t("number", { number: order.orderNumber })}
              </th>
              <td className="px-4 py-3 font-semibold whitespace-nowrap">{titleOf(order.table)}</td>
              <td className="min-w-56 px-4 py-3">
                <OrderItems items={order.items} compact />
              </td>
              <td className="px-4 py-3">
                <div className="flex flex-wrap gap-1.5">
                  <BusinessTag order={order} />
                  <PreparationTag order={order} />
                </div>
              </td>
              <td className="px-4 py-3 text-sm">
                <PaymentNote order={order} />
              </td>
              <td className="px-4 py-3 text-sm whitespace-nowrap tabular-nums">
                {format.dateTime(new Date(order.acceptedAt), { hour: "2-digit", minute: "2-digit" })}
              </td>
              <td className="min-w-44 px-4 py-3">
                <div className="flex flex-col gap-2">
                  <ServeControl order={order} afterAction={afterAction} />
                  <ActionButton onClick={() => onDetail(order.id)}>{t("detail")}</ActionButton>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
