import { useSyncExternalStore } from "react";

const changed = "browser-setting";
/** What was chosen while the browser refuses to keep anything. */
const unsaved = new Map<string, string>();

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return unsaved.get(key) ?? null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    unsaved.set(key, value);
  }
  window.dispatchEvent(new Event(changed));
}

function subscribe(onChange: () => void) {
  window.addEventListener(changed, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(changed, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/**
 * A display preference kept in this browser; the first allowed value is the default. Every script of the page can read
 * it, so it never holds anything that identifies or authorises a person.
 */
export function useBrowserSetting<T extends string>(
  key: string,
  allowed: readonly [T, ...T[]],
): readonly [value: T, change: (value: T) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => allowed.find((candidate) => candidate === read(key)) ?? allowed[0],
    () => allowed[0],
  );
  return [value, (next) => write(key, next)];
}
