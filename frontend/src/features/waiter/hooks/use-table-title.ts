import { useTranslations } from "next-intl";
import { useCallback } from "react";
import type { TableSummary } from "../model/types";

/** The name of a table as people say it: its own name, else "Table 12", else the number as it is (such as "A1"). */
export function useTableTitle(): (table: Pick<TableSummary, "tableNumber" | "displayName">) => string {
  const t = useTranslations("waiter");
  return useCallback(
    ({ displayName, tableNumber }) =>
      displayName?.trim() || (/^\d/.test(tableNumber) ? t("tableTitle", { number: tableNumber }) : tableNumber),
    [t],
  );
}
