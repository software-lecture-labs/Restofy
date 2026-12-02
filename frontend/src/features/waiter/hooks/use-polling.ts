import { useEffect } from "react";

/**
 * Runs `load` now, then again every `interval` milliseconds while the page is visible, and at once when it becomes
 * visible again. A hidden tab asks nothing, so it does not use up the request budget of the person
 * (the `restofy.rate-limit.limits.*` of the Waiter service). A new `load` (another query) starts over; an interval of 0 reads only once.
 */
export function usePolling(load: () => unknown, interval: number, enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const visible = () => document.visibilityState !== "hidden";
    const start = () => {
      clearInterval(timer);
      if (interval > 0) timer = setInterval(() => void load(), interval);
    };
    const onVisibility = () => {
      if (!visible()) {
        clearInterval(timer);
        return;
      }
      void load();
      start();
    };

    void load();
    if (visible()) start();
    if (interval > 0) document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [load, interval, enabled]);
}
