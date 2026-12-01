import { useEffect, useRef } from "react";

/**
 * Calls `tick` every `intervalMs` while the tab is visible and `enabled` is true, and once more when the tab comes
 * back to the foreground. A hidden tab asks nothing, which spares the restaurant's Wi-Fi and the server. Reading an
 * order does not renew the guest's idle window, so polling never keeps a table session alive by itself.
 */
export function usePolling(tick: () => void, intervalMs: number, enabled: boolean): void {
  const latest = useRef(tick);
  useEffect(() => {
    latest.current = tick;
  }, [tick]);

  useEffect(() => {
    if (!enabled) return;
    const run = () => {
      if (document.visibilityState === "visible") latest.current();
    };
    const timer = setInterval(run, intervalMs);
    document.addEventListener("visibilitychange", run);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", run);
    };
  }, [intervalMs, enabled]);
}
