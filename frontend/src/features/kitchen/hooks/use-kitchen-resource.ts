import { useCallback, useEffect, useRef, useState } from "react";
import { problemOf, type Problem } from "@/shared/lib/api";

/**
 * One read at a time, with stale responses discarded when the selected filters change. A reload asked for while a read
 * is on its way is not dropped: that read may have started before a change, so one more read follows as soon as it is
 * done. Any number of such requests make a single follow-up read.
 *
 * `reload` is one stable function: a command that started before a filter change may call it afterwards, and it still
 * reads, and keeps the answer, for the filters shown now.
 */
export function useKitchenResource<T>(key: string, read: () => Promise<T>) {
  const [state, setState] = useState<{ key: string; value: T | null; problem: Problem | null; busy: boolean }>({
    key: "", value: null, problem: null, busy: true,
  });
  const latest = useRef(0);
  const loading = useRef(false);
  const queued = useRef(false);
  const current = useRef({ key, read });
  // Declared before the effect that reads, so a new filter is in place before its first read starts.
  useEffect(() => { current.current = { key, read }; });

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
      // The filters and their read come from the same, current place, and the answer is kept only for those filters.
      const { key: forKey, read: readNow } = current.current;
      const stillShown = () => request === latest.current && forKey === current.current.key;
      setState((before) => ({ ...before, busy: true }));
      try {
        const value = await readNow();
        if (stillShown()) setState({ key: forKey, value, problem: null, busy: false });
      } catch (error: unknown) {
        if (stillShown()) setState({ key: forKey, value: null, problem: problemOf(error), busy: false });
      }
    } while (queued.current && request === latest.current);
    // A newer read (other filters, or the screen closed) owns the flag once this one is superseded.
    if (request === latest.current) loading.current = false;
  }, []);

  useEffect(() => {
    void reload();
    return () => { latest.current += 1; loading.current = false; queued.current = false; };
  }, [key, reload]);

  return { value: state.key === key ? state.value : null,
    problem: state.key === key ? state.problem : null,
    busy: state.busy || state.key !== key, reload };
}
