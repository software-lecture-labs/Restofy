import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { waiterProblemOf, type WaiterProblem } from "../model/problems";
import type { Page } from "../model/types";
import { usePolling } from "./use-polling";

export type PageState<T> = Readonly<{
  /** The page of the current query; null while it is read for the first time. */
  page: Page<T> | null;
  problem: WaiterProblem | null;
  loading: boolean;
  refresh: () => Promise<void>;
}>;

/**
 * One page of a list for a query. `key` names the query: when it changes, the page of the old query is not shown as if
 * it belonged to the new one. With an interval the page is read again while the tab is visible.
 */
export function usePage<T>(load: () => Promise<Page<T>>, key: string, interval = 0): PageState<T> {
  const [state, setState] = useState<{
    key: string | null;
    page: Page<T> | null;
    problem: WaiterProblem | null;
    loading: boolean;
  }>({ key: null, page: null, problem: null, loading: true });
  const latest = useRef(0);
  const loader = useRef(load);
  // Before the reading effect of the same commit, so a new query is read with its own loader.
  useLayoutEffect(() => {
    loader.current = load;
  });

  const refresh = useCallback(async () => {
    const request = ++latest.current;
    setState((before) => ({ ...before, loading: true }));
    try {
      const page = await loader.current();
      if (request !== latest.current) return;
      setState({ key, page, problem: null, loading: false });
    } catch (error) {
      if (request !== latest.current) return;
      setState((before) => ({ ...before, key, problem: waiterProblemOf(error), loading: false }));
    }
  }, [key]);

  usePolling(refresh, interval);
  const current = state.key === key;
  return {
    page: current ? state.page : null,
    problem: current ? state.problem : null,
    loading: state.loading || !current,
    refresh,
  };
}
