import { useMemo } from "react";
import { problemOf, type Problem, type ProblemKind } from "@/shared/lib/api";
import { archiveTable, createTable, setTableActive, updateTable } from "../api/tables-api";
import { sameValues, type Table, type TableValues } from "../model/table";
import type { TableStore } from "./use-tables";

export type SaveProblem = Problem | Readonly<{ kind: "numberTaken" }>;

/** The table as the service has it now; with a problem it is the current state, when that could be read. */
export type Outcome<P = Problem> = Readonly<{ table: Table; problem?: undefined } | { table?: Table; problem: P }>;

/** After these the table may be different from what the screen shows. */
export const readAgainAfter: readonly ProblemKind[] = ["offline", "unavailable", "conflict", "notFound", "unexpected"];

type Store = Pick<TableStore, "put" | "refresh" | "reload" | "remove">;

/**
 * Changes tables. Nothing is shown before the service answered and nothing is sent twice: when an answer is missing,
 * the table is read again to see whether the change has arrived.
 */
export function tableChanges({ put, refresh, reload, remove }: Store) {
  async function change(table: Table, send: () => Promise<Table>, arrived: (now: Table) => boolean): Promise<Outcome> {
    try {
      const changed = await send();
      put(changed);
      return { table: changed };
    } catch (error) {
      const problem = problemOf(error);
      if (!readAgainAfter.includes(problem.kind)) return { problem };
      const { table: now } = await refresh(table.id);
      if (!now) return { problem };
      const answerMissing = problem.kind === "offline" || problem.kind === "unavailable";
      return answerMissing && now.version > table.version && arrived(now) ? { table: now } : { problem, table: now };
    }
  }

  async function create(values: TableValues): Promise<Outcome<SaveProblem>> {
    try {
      const table = await createTable(values);
      put(table);
      return { table };
    } catch (error) {
      const problem = problemOf(error);
      if (problem.kind === "conflict") return { problem: { kind: "numberTaken" } };
      if (readAgainAfter.includes(problem.kind)) void reload();
      return { problem };
    }
  }

  async function update(table: Table, values: TableValues): Promise<Outcome<SaveProblem>> {
    const outcome = await change(
      table,
      () => updateTable(table, values),
      (now) => sameValues(now, values),
    );
    // The service refuses an outdated change and a taken number alike; only the first comes with a newer table.
    if (outcome.problem?.kind !== "conflict" || outcome.table?.version !== table.version) return outcome;
    return { ...outcome, problem: { kind: "numberTaken" } };
  }

  /** Nothing comes back when the table is gone; with a problem comes its current state, when that could be read. */
  async function archive(table: Table): Promise<Readonly<{ problem?: Problem; table?: Table }>> {
    try {
      await archiveTable(table);
      remove(table.id);
      return {};
    } catch (error) {
      const problem = problemOf(error);
      if (!readAgainAfter.includes(problem.kind)) return { problem };
      // Reading a table that is gone lets go of it.
      const answer = await refresh(table.id);
      const answerMissing = problem.kind === "offline" || problem.kind === "unavailable";
      if (answerMissing && answer.problem?.kind === "notFound") return {};
      return answer.table ? { problem, table: answer.table } : { problem };
    }
  }

  return {
    archive,
    /** Saves a table, or a new one when there is none yet. */
    save: (table: Table | null, values: TableValues) => (table ? update(table, values) : create(values)),
    setActive: (table: Table, active: boolean) =>
      change(
        table,
        () => setTableActive(table, active),
        (now) => (now.status !== "passive") === active,
      ),
  };
}

export function useTableChanges({ put, refresh, reload, remove }: Store) {
  return useMemo(() => tableChanges({ put, refresh, reload, remove }), [put, refresh, reload, remove]);
}
