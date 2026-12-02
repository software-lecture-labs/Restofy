import { useCallback, useEffect, useRef, useState } from "react";
import { problemOf, type Problem } from "@/shared/lib/api";
import { listTables, readTable } from "../api/tables-api";
import type { Table } from "../model/table";

interface State {
  /** Nothing until the first answer. Stays when a later reading fails. */
  tables: readonly Table[] | null;
  problem: Problem | null;
  busy: boolean;
  /** Counts the answers, so that what depends on the tables knows when to look again. */
  revision: number;
}

/** A table as the service has it now, or why that is not known. */
export type Answer = Readonly<{ table: Table; problem?: undefined } | { table?: undefined; problem: Problem }>;

export interface TableStore extends State {
  /** Reads all tables again and says whether that succeeded. */
  reload: () => Promise<boolean>;
  /** Takes over a table the service answered with. */
  put: (table: Table) => void;
  /** Reads one table again. */
  refresh: (id: string) => Promise<Answer>;
  /** Lets go of a table the service does not show any more. */
  remove: (id: string) => void;
}

function withTable(tables: readonly Table[], table: Table): readonly Table[] {
  const known = tables.find(({ id }) => id === table.id);
  if (!known) return [...tables, table];
  return known.version > table.version ? tables : tables.map((other) => (other === known ? table : other));
}

/** The tables of the restaurant, read when the screen opens and again on demand. */
export function useTables(): TableStore {
  const [state, setState] = useState<State>({ tables: null, problem: null, busy: true, revision: 0 });
  const latest = useRef(0);
  const reading = useRef(false);

  const load = useCallback(async () => {
    const request = ++latest.current;
    reading.current = true;
    try {
      const tables = await listTables();
      if (request !== latest.current) return false;
      reading.current = false;
      setState(({ revision }) => ({ tables, problem: null, busy: false, revision: revision + 1 }));
      return true;
    } catch (error) {
      if (request !== latest.current) return false;
      reading.current = false;
      setState((before) => ({ ...before, problem: problemOf(error), busy: false }));
      return false;
    }
  }, []);

  useEffect(() => {
    void load();
    return () => {
      latest.current += 1;
    };
  }, [load]);

  const reload = useCallback(() => {
    setState((before) => ({ ...before, busy: true }));
    return load();
  }, [load]);

  const put = useCallback(
    (table: Table) => {
      setState((before) => ({ ...before, tables: withTable(before.tables ?? [], table) }));
      // The answer on its way may be from before the change.
      if (reading.current) void load();
    },
    [load],
  );

  const remove = useCallback(
    (id: string) => {
      setState((before) => ({ ...before, tables: before.tables?.filter((table) => table.id !== id) ?? null }));
      // The answer on its way may still have the table.
      if (reading.current) void load();
    },
    [load],
  );

  const refresh = useCallback(
    async (id: string): Promise<Answer> => {
      try {
        const table = await readTable(id);
        put(table);
        return { table };
      } catch (error) {
        const problem = problemOf(error);
        if (problem.kind === "notFound") remove(id);
        return { problem };
      }
    },
    [put, remove],
  );

  return { ...state, reload, put, refresh, remove };
}
