"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { useStaffRole } from "@/features/auth";
import { ActionButton } from "@/shared/components/ui/action-button";
import { EmptyState } from "@/shared/components/ui/empty-state";
import { LineIcon } from "@/shared/components/ui/line-icon";
import { Pagination } from "@/shared/components/ui/pagination";
import { ProblemNotice } from "@/shared/components/ui/problem-notice";
import { SearchBox } from "@/shared/components/ui/search-box";
import { SegmentedControl } from "@/shared/components/ui/segmented-control";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { StatList } from "@/shared/components/ui/stat-list";
import { StatusDot } from "@/shared/components/ui/status-dot";
import { useBrowserSetting } from "@/shared/hooks/use-browser-setting";
import { useReducedMotion } from "@/shared/hooks/use-reduced-motion";
import { useQrCodes } from "../hooks/use-qr-codes";
import { useTables } from "../hooks/use-tables";
import { countTables, findTables, sortTables, type Table, type TableFilter } from "../model/table";
import { TableCard } from "./table-card";
import { TableRow } from "./table-row";
import { statusDots } from "./table-state";

const perPage = 12;
/** The last chair of a full page has arrived by then. */
const openingTime = 1900;
const planGrid = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,232px),1fr))] gap-3";

const icons = {
  refresh: ["M20 11a8 8 0 1 0-2.3 6.3", "M20 5v6h-6"],
  plan: ["M4 4h7v7H4z", "M13 4h7v7h-7z", "M4 13h7v7H4z", "M13 13h7v7h-7z"],
  list: ["M4 6h16", "M4 12h16", "M4 18h16"],
};

/** The tables of the restaurant with the state of each and of its QR code. */
export function TablesScreen() {
  const t = useTranslations("tables");
  const locale = useLocale();
  const isAdmin = useStaffRole() === "ADMIN";
  const moves = !useReducedMotion();
  const { tables, problem, busy, revision, reload } = useTables();
  const [view, setView] = useBrowserSetting("tables.view", ["plan", "list"]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<TableFilter>("all");
  const [wantedPage, setWantedPage] = useState(0);
  const searchField = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const opened = useOpened(tables !== null);

  const titleOf = ({ name, number }: Table) => name || (/^\d/.test(number) ? t("title", { number }) : number);
  const found = findTables(sortTables(tables ?? [], locale), { query, filter, locale, titleOf });
  const pages = Math.max(1, Math.ceil(found.length / perPage));
  const page = Math.min(wantedPage, pages - 1);
  const shown = found.slice(page * perPage, (page + 1) * perPage);
  const codeOf = useQrCodes(
    shown.map(({ id }) => id),
    { enabled: isAdmin, revision },
  );

  const search = (value: string) => {
    setQuery(value);
    setWantedPage(0);
  };
  const choose = (value: TableFilter) => {
    setFilter(value);
    setWantedPage(0);
  };
  const clear = () => {
    search("");
    choose("all");
    searchField.current?.focus();
  };
  const turnTo = (target: number) => {
    setWantedPage(target);
    list.current?.scrollIntoView?.({ block: "start", behavior: moves ? "smooth" : "auto" });
  };
  const announcement = tables ? t("found", { count: found.length }) : busy ? t("loading") : "";
  const Item = view === "plan" ? TableCard : TableRow;

  return (
    <div className="flex flex-col gap-4">
      <p role="status" className="sr-only">
        {announcement}
      </p>
      {problem && <ProblemNotice problem={problem} onRetry={reload} />}
      {tables === null ? (
        !problem && <Loading />
      ) : (
        <>
          <Summary tables={tables} animate={moves} />
          <div className="flex flex-wrap items-center gap-2">
            <SearchBox
              ref={searchField}
              label={t("search.label")}
              placeholder={t("search.placeholder")}
              value={query}
              onChange={search}
              className="max-w-[300px] min-w-0 flex-[1_1_220px] max-[700px]:max-w-none max-[700px]:basis-full"
            />
            <SegmentedControl
              label={t("filter.label")}
              value={filter}
              onChange={choose}
              options={(["all", "active", "passive"] as const).map((value) => ({ value, label: t(`filter.${value}`) }))}
              className="max-[700px]:flex-1"
            />
            <SegmentedControl
              label={t("view.label")}
              value={view}
              onChange={setView}
              options={(["plan", "list"] as const).map((value) => ({
                value,
                label: t(`view.${value}`),
                icon: icons[value],
              }))}
            />
            <ActionButton
              aria-disabled={busy}
              onClick={() => !busy && reload()}
              className="ms-auto aria-disabled:opacity-60 max-[700px]:ms-0 max-[700px]:w-full"
            >
              <LineIcon paths={icons.refresh} className={`size-5 ${busy ? "motion-safe:animate-spin" : ""}`} />
              {t("refreshAll")}
            </ActionButton>
          </div>
          <div ref={list} className="flex scroll-mt-24 flex-col gap-4">
            {tables.length === 0 ? (
              <EmptyState text={t("empty")} />
            ) : found.length === 0 ? (
              <EmptyState text={t("noMatch")}>
                <ActionButton onClick={clear}>{t("clear")}</ActionButton>
              </EmptyState>
            ) : (
              <ul
                role="list"
                className={`${view === "plan" ? planGrid : "rounded-[20px] border border-line"} ${moves && !opened ? "enter" : ""}`}
              >
                {shown.map((table, order) => (
                  <Item
                    key={table.id}
                    table={table}
                    title={titleOf(table)}
                    code={isAdmin ? codeOf(table.id) : undefined}
                    order={order}
                  />
                ))}
              </ul>
            )}
            {pages > 1 && (
              <Pagination
                page={page}
                pages={pages}
                summary={t("range", {
                  from: page * perPage + 1,
                  to: page * perPage + shown.length,
                  total: found.length,
                })}
                onChange={turnTo}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** Whether the opening of the screen is over. */
function useOpened(visible: boolean): boolean {
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => setOpened(true), openingTime);
    return () => clearTimeout(timer);
  }, [visible]);
  return opened;
}

function Summary({ tables, animate }: Readonly<{ tables: readonly Table[]; animate: boolean }>) {
  const t = useTranslations("tables");
  const counts = countTables(tables);
  return (
    <StatList
      label={t("summary")}
      animate={animate}
      stats={[
        { key: "total", label: t("counts.total"), value: counts.total },
        ...(["free", "occupied", "cleaning", "passive"] as const).map((status) => ({
          key: status,
          label: t(`counts.${status}`),
          value: counts[status],
          marker: <StatusDot shape={statusDots[status]} />,
        })),
      ]}
    />
  );
}

function Loading() {
  return (
    <>
      <Skeleton className="h-[50px] rounded-2xl" />
      <Skeleton className="h-11 max-w-[300px] rounded-[14px]" />
      <div className={planGrid}>
        {Array.from({ length: perPage }, (_, index) => (
          <Skeleton key={index} className="h-[240px] rounded-[20px]" />
        ))}
      </div>
    </>
  );
}
