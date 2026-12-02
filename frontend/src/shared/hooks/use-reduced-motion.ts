import { useSyncExternalStore } from "react";

const query = "(prefers-reduced-motion: reduce)";

const media = () => (typeof window.matchMedia === "function" ? window.matchMedia(query) : null);

function subscribe(onChange: () => void) {
  const setting = media();
  setting?.addEventListener("change", onChange);
  return () => setting?.removeEventListener("change", onChange);
}

/** Whether the person asked the system for less motion. Nothing moves until that is known. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => media()?.matches ?? true,
    () => true,
  );
}
