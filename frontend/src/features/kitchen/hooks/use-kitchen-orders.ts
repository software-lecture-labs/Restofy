import { useCallback, useEffect, useRef, useState } from "react";
import { problemOf, type Problem } from "@/shared/lib/api";
import { listOrders } from "../api/kitchen-api";
import type { KitchenOrderSummary, KitchenStatusFilter, Page } from "../model/types";

/**
 * How often the open queue is read again. The Kitchen service allows 300 list reads a minute per person (KITCHEN-INT-05),
 * so this uses a small part of it and leaves room for opening orders and for a second screen of the same person.
 */
export const REFRESH_MS = 20_000;

/** Without a usable Retry-After a refused read waits this long before the queue is read again by itself. */
const RATE_LIMIT_FALLBACK_MS = 30_000;

/** The queues that change while the kitchen works; the finished ones are history and are read on demand. */
const live: ReadonlySet<KitchenStatusFilter> = new Set(["ACTIVE", "WAITING", "PREPARING"]);

interface Shown {
  /** Nothing until the first answer; stays when a later reading fails. */
  page: Page<KitchenOrderSummary> | null;
  problem: Problem | null;
  busy: boolean;
}

interface State extends Shown {
  /** The status and page the answer is for; another one is not shown for a newly chosen status. */
  key: string | null;
}

export interface OrderQueue extends Shown {
  reload: () => Promise<void>;
  /** Whether the list reads itself again while it is shown. */
  live: boolean;
}

/**
 * One page of the kitchen queue for a status. A live queue is read again every REFRESH_MS while the tab is visible and
 * once more when the person comes back to it; a hidden tab asks nothing. A rate limit stops the reading until the
 * service's Retry-After has passed, and a reading never starts while the previous one is still on its way.
 */
export function useKitchenOrders(filter: KitchenStatusFilter, pageNumber: number): OrderQueue {
  const key = `${filter}:${pageNumber}`;
  const [state, setState] = useState<State>({ page: null, problem: null, busy: true, key: null });
  const latest = useRef(0);
  const reading = useRef(false);
  const pausedUntil = useRef(0);

  const load = useCallback((): Promise<void> => {
    const request = ++latest.current;
    const forKey = `${filter}:${pageNumber}`;
    reading.current = true;
    return listOrders(filter, pageNumber).then(
      (page) => {
        if (request !== latest.current) return;
        reading.current = false;
        setState({ page, problem: null, busy: false, key: forKey });
      },
      (error: unknown) => {
        if (request !== latest.current) return;
        reading.current = false;
        const problem = problemOf(error);
        if (problem.kind === "rateLimited") {
          pausedUntil.current = Date.now() + (problem.retryAfter ?? RATE_LIMIT_FALLBACK_MS / 1000) * 1000;
        }
        setState((before) => ({
          page: before.key === forKey ? before.page : null,
          problem,
          busy: false,
          key: forKey,
        }));
      },
    );
  }, [filter, pageNumber]);

  useEffect(() => {
    void load();
    return () => {
      latest.current += 1;
      reading.current = false;
    };
  }, [load]);

  const isLive = live.has(filter);
  useEffect(() => {
    if (!isLive) return;
    const tick = () => {
      if (document.visibilityState !== "visible" || reading.current || Date.now() < pausedUntil.current) return;
      void load();
    };
    const timer = setInterval(tick, REFRESH_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [isLive, load]);

  const reload = useCallback(async () => {
    if (reading.current) return;
    setState((before) => ({ ...before, busy: true }));
    await load();
  }, [load]);

  const current = state.key === key;
  return {
    page: current ? state.page : null,
    problem: current ? state.problem : null,
    busy: state.busy || !current,
    reload,
    live: isLive,
  };
}
