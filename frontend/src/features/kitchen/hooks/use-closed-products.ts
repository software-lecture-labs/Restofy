import { useCallback, useEffect, useRef, useState } from "react";
import { problemOf, type Problem } from "@/shared/lib/api";
import { listClosedProducts } from "../api/kitchen-api";
import type { ClosedProduct, ClosedStatus, Page } from "../model/types";

interface State {
  page: Page<ClosedProduct> | null;
  problem: Problem | null;
  busy: boolean;
}

export interface ClosedProducts extends State {
  reload: () => Promise<void>;
}

/**
 * The closed products as the Menu service reports them. Read when shown and again on demand or after a change; Menu is
 * the only source, so a failure is shown as one and never as an empty list.
 */
export function useClosedProducts(pageNumber: number, status?: ClosedStatus): ClosedProducts {
  const [state, setState] = useState<State>({ page: null, problem: null, busy: true });
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    try {
      const page = await listClosedProducts(pageNumber, status);
      if (request === latest.current) setState({ page, problem: null, busy: false });
    } catch (error) {
      if (request === latest.current) setState((before) => ({ ...before, problem: problemOf(error), busy: false }));
    }
  }, [pageNumber, status]);

  useEffect(() => {
    void load();
    return () => {
      latest.current += 1;
    };
  }, [load]);

  const reload = useCallback(async () => {
    setState((before) => ({ ...before, busy: true }));
    await load();
  }, [load]);

  return { ...state, reload };
}
