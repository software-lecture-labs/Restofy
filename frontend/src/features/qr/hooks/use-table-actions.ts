import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { useProblemText } from "@/shared/hooks/use-problem-text";
import type { useToast } from "@/shared/hooks/use-toast";
import type { Problem } from "@/shared/lib/api";
import type { Table } from "../model/table";
import type { useTableChanges } from "./use-table-changes";
import type { TableStore } from "./use-tables";

type Work = "refresh" | "active";

/** What can be done with a table where it is shown. */
export type TableActions = Readonly<{
  busy: Work | undefined;
  refresh: () => void;
  edit: () => void;
  setActive: (active: boolean) => void;
}>;

/** The chairs of a woken table have arrived by then. */
const wakingTime = 1400;

type Options = Readonly<{
  tables: Pick<TableStore, "refresh">;
  codes: { refresh: (id: string) => Promise<void> };
  changes: ReturnType<typeof useTableChanges>;
  titleOf: (table: Table) => string;
  edit: (table: Table) => void;
  show: ReturnType<typeof useToast>[1];
}>;

/** Runs the actions of the shown tables and reports how they went. `woken` has just been taken into use. */
export function useTableActions({ tables, codes, changes, titleOf, edit, show }: Options) {
  const t = useTranslations("tables.done");
  const problemText = useProblemText();
  const [working, setWorking] = useState<ReadonlyMap<string, Work>>(new Map());
  const [woken, setWoken] = useState<string | null>(null);

  useEffect(() => {
    if (woken === null) return;
    const timer = setTimeout(() => setWoken(null), wakingTime);
    return () => clearTimeout(timer);
  }, [woken]);

  async function run(id: string, work: Work, action: () => Promise<Problem | undefined>, done: string) {
    if (working.has(id)) return;
    setWorking((before) => new Map(before).set(id, work));
    const problem = await action();
    setWorking((before) => new Map([...before].filter(([other]) => other !== id)));
    if (problem) show(problemText(problem), "problem");
    else show(done);
  }

  const actionsOf = (table: Table): TableActions => ({
    busy: working.get(table.id),
    edit: () => edit(table),
    refresh: () =>
      void run(
        table.id,
        "refresh",
        async () => (await Promise.all([tables.refresh(table.id), codes.refresh(table.id)]))[0].problem,
        t("refreshed", { table: titleOf(table) }),
      ),
    setActive: (active) =>
      void run(
        table.id,
        "active",
        async () => {
          const { problem } = await changes.setActive(table, active);
          if (active && !problem) setWoken(table.id);
          return problem;
        },
        t(active ? "activated" : "deactivated"),
      ),
  });

  return { actionsOf, woken };
}
