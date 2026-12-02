import { useSyncExternalStore } from "react";

const STEP = 15_000;

function everyStep(onChange: () => void) {
  const timer = setInterval(onChange, STEP);
  return () => clearInterval(timer);
}

const current = () => Math.floor(Date.now() / STEP) * STEP;
const onServer = () => 0;

/** The time, moving on every 15 seconds: enough for "waiting 3 min" without re-rendering every second. */
export function useNow(): number {
  return useSyncExternalStore(everyStep, current, onServer);
}
