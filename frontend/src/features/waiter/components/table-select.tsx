"use client";

import { useTranslations } from "next-intl";
import { useId } from "react";
import { useTableTitle } from "../hooks/use-table-title";
import { useWaiter } from "./waiter-context";

/** Narrows a list to one table of the restaurant; empty means all tables. */
export function TableSelect({ value, onChange }: Readonly<{ value: string; onChange: (tableId: string) => void }>) {
  const t = useTranslations("waiter");
  const id = useId();
  const titleOf = useTableTitle();
  const { board } = useWaiter();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-semibold">
        {t("tableFilter")}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-11 min-w-44 rounded-[14px] border border-line bg-surface-muted px-3 text-fg focus:outline-2 focus:outline-brand-text"
      >
        <option value="">{t("allTables")}</option>
        {(board.tables ?? []).map((table) => (
          <option key={table.id} value={table.id}>
            {titleOf(table)}
          </option>
        ))}
      </select>
    </div>
  );
}
