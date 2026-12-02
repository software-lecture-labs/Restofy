import { useCallback, useEffect, useRef, useState } from "react";
import { problemOf, type Problem } from "@/shared/lib/api";

/**
 * One read at a time, with stale responses discarded when the selected filters change. A reload asked for while a read
 * is on its way is not dropped: that read may have started before a change, so one more read follows as soon as it is
 * done. Any number of such requests make a single follow-up read.
 */
export function useKitchenResource<T>(key: string, read: () => Promise<T>) {
  const [state, setState] = useState<{ key: string; value: T | null; problem: Problem | null; busy: boolean }>({
    key: "", value: null, problem: null, busy: true,
  });
  const latest = useRef(0);
  const loading = useRef(false);
  const queued = useRef(false);
  const readRef = useRef(read);
  useEffect(() => { readRef.current = read; });

  const reload = useCallback(async () => {
    if (loading.current) {
      queued.current = true;
      return;
    }
    loading.current = true;
    let request: number;
    do {
      queued.current = false;
      request = ++latest.current;
      setState((before) => ({ ...before, busy: true }));
      try {
        const value = await readRef.current();
        if (request === latest.current) setState({ key, value, problem: null, busy: false });
      } catch (error: unknown) {
        if (request === latest.current) setState({ key, value: null, problem: problemOf(error), busy: false });
      }
    } while (queued.current && request === latest.current);
    // A newer read (other filters, or the screen closed) owns the flag once this one is superseded.
    if (request === latest.current) loading.current = false;
  }, [key]);

  useEffect(() => {
    void reload();
    return () => { latest.current += 1; loading.current = false; queued.current = false; };
  }, [reload]);

  return { value: state.key === key ? state.value : null,
    problem: state.key === key ? state.problem : null,
    busy: state.busy || state.key !== key, reload };
}
