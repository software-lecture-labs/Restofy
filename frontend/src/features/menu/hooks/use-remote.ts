"use client";

import { useCallback, useEffect, useState } from "react";

type Settled<T> = Readonly<{ key: string; attempt: number; data?: T; error?: unknown }>;

export type Remote<T> = Readonly<{
  data: T | undefined;
  error: unknown;
  loading: boolean;
  reload: () => void;
}>;

/**
 * Loads one resource in the browser. The answer of an older request never replaces a newer one (the key changed while it
 * was in flight), and `loading` is true from the moment the key changes, not one render later.
 */
export function useRemote<T>(key: string, load: () => Promise<T>): Remote<T> {
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<Settled<T> | null>(null);

  useEffect(() => {
    let active = true;
    load().then(
      (data) => active && setSettled({ key, attempt, data }),
      (error: unknown) => active && setSettled({ key, attempt, error }),
    );
    return () => {
      active = false;
    };
  }, [key, attempt, load]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const current = settled?.key === key && settled.attempt === attempt ? settled : null;
  return { data: current?.data, error: current?.error, loading: current === null, reload };
}
