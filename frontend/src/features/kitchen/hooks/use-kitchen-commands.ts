import { useCallback, useEffect, useRef, useState } from "react";
import { problemOf, type Problem } from "@/shared/lib/api";
import { CommandKeys } from "../model/idempotency";

export type CommandResult<T> = Readonly<{ ok: true; value: T } | { ok: false; problem: Problem }>;

export interface KitchenCommands {
  /** Whether this command is on its way; its button must not send it a second time. */
  running: (command: string) => boolean;
  /** Seconds until the service accepts commands again after a rate limit, or 0. */
  waitSeconds: number;
  /**
   * Sends a command once. Its Idempotency-Key is kept while the outcome is unknown, so pressing again after a lost
   * answer repeats the same command instead of making a second one. Nothing is ever sent again by itself.
   */
  run: <T>(command: string, action: (key: string) => Promise<T>) => Promise<CommandResult<T>>;
}

/** Without a usable Retry-After the commands wait this long after a rate limit. */
const RATE_LIMIT_FALLBACK_S = 10;

/** The commands of the kitchen screen: preparation, cancellation answers and product availability. */
export function useKitchenCommands(): KitchenCommands {
  const keys = useRef(new CommandKeys());
  const inFlight = useRef(new Set<string>());
  const [running, setRunning] = useState<ReadonlySet<string>>(new Set());
  const [blockedUntil, setBlockedUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (blockedUntil <= now) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(1000, blockedUntil - now));
    return () => clearTimeout(timer);
  }, [blockedUntil, now]);

  const waitSeconds = Math.max(0, Math.ceil((blockedUntil - now) / 1000));

  const run = useCallback(
    async <T>(command: string, action: (key: string) => Promise<T>): Promise<CommandResult<T>> => {
      if (inFlight.current.has(command)) return { ok: false, problem: { kind: "conflict" } };
      const wait = Math.ceil((blockedUntil - Date.now()) / 1000);
      if (wait > 0) return { ok: false, problem: { kind: "rateLimited", retryAfter: wait } };

      inFlight.current.add(command);
      setRunning(new Set(inFlight.current));
      try {
        const value = await action(keys.current.keyFor(command));
        keys.current.settle(command);
        return { ok: true, value };
      } catch (error) {
        keys.current.settle(command, error);
        const problem = problemOf(error);
        if (problem.kind === "rateLimited") {
          const until = Date.now() + (problem.retryAfter ?? RATE_LIMIT_FALLBACK_S) * 1000;
          setBlockedUntil(until);
          setNow(Date.now());
        }
        return { ok: false, problem };
      } finally {
        inFlight.current.delete(command);
        setRunning(new Set(inFlight.current));
      }
    },
    [blockedUntil],
  );

  const isRunning = useCallback((command: string) => running.has(command), [running]);

  return { running: isRunning, waitSeconds, run };
}
