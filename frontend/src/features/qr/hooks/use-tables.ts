import { useCallback, useEffect, useRef, useState } from "react";
import { problemOf, type Problem } from "@/shared/lib/api";
import { listTables } from "../api/tables-api";
import type { Table } from "../model/table";

interface State {
  /** Nothing until the first answer. Stays when a later reading fails. */
  tables: readonly Table[] | null;
  problem: Problem | null;
  busy: boolean;
  /** Counts the answers, so that what depends on the tables knows when to look again. */
  revision: number;
}

/** The tables of the restaurant, read when the screen opens and again on demand. */
export function useTables(): State & { reload: () => void } {
  const [state, setState] = useState<State>({ tables: null, problem: null, busy: true, revision: 0 });
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    try {
      const tables = await listTables();
      if (request !== latest.current) return;
      setState(({ revision }) => ({ tables, problem: null, busy: false, revision: revision + 1 }));
    } catch (error) {
      if (request !== latest.current) return;
      setState((before) => ({ ...before, problem: problemOf(error), busy: false }));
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
    void load();
  }, [load]);

  return { ...state, reload };
}
