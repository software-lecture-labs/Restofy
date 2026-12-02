import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/lib/api";
import { aCall, anOrder, aTable } from "../testing/fixtures";

const api = vi.hoisted(() => ({
  listAllTables: vi.fn(),
  listOpenCalls: vi.fn(),
  listAwaitingDelivery: vi.fn(),
}));
vi.mock("../api/waiter-api", () => api);

import { BOARD_INTERVAL, useWaiterBoard } from "./use-waiter-board";

function setVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
  document.dispatchEvent(new Event("visibilitychange"));
}

beforeEach(() => {
  api.listAllTables.mockReset().mockResolvedValue([aTable()]);
  api.listOpenCalls.mockReset().mockResolvedValue([aCall()]);
  api.listAwaitingDelivery.mockReset().mockResolvedValue([anOrder()]);
});

afterEach(() => {
  vi.useRealTimers();
  setVisibility("visible");
});

describe("useWaiterBoard", () => {
  it("reads the tables, the waiting calls and the ready orders together", async () => {
    const { result } = renderHook(() => useWaiterBoard());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.tables).toHaveLength(1);
    expect(result.current.openCalls).toHaveLength(1);
    expect(result.current.awaitingDelivery).toHaveLength(1);
    expect(result.current.problem).toBeNull();
    expect(result.current.updatedAt).not.toBeNull();
  });

  it("keeps what it had when one part fails and says why", async () => {
    const { result } = renderHook(() => useWaiterBoard());
    await waitFor(() => expect(result.current.loading).toBe(false));
    const updatedAt = result.current.updatedAt;

    api.listOpenCalls.mockRejectedValueOnce(new ApiError(429, { retryAfterSeconds: 20, code: "RATE_LIMITED" }));
    api.listAllTables.mockResolvedValueOnce([aTable({ id: "new" })]);
    await act(() => result.current.refresh());

    expect(result.current.problem).toMatchObject({ kind: "rateLimited", retryAfter: 20 });
    expect(result.current.openCalls).toHaveLength(1);
    expect(result.current.tables?.[0].id).toBe("new");
    expect(result.current.updatedAt).toBe(updatedAt);
  });

  it("asks again on its interval only while the tab is visible", async () => {
    vi.useFakeTimers();
    renderHook(() => useWaiterBoard());
    await act(async () => {});
    expect(api.listAllTables).toHaveBeenCalledTimes(1);

    await act(async () => vi.advanceTimersByTime(BOARD_INTERVAL));
    expect(api.listAllTables).toHaveBeenCalledTimes(2);

    act(() => setVisibility("hidden"));
    await act(async () => vi.advanceTimersByTime(BOARD_INTERVAL * 3));
    expect(api.listAllTables).toHaveBeenCalledTimes(2);

    act(() => setVisibility("visible"));
    expect(api.listAllTables).toHaveBeenCalledTimes(3);
  });

  it("does nothing while it is switched off", () => {
    renderHook(() => useWaiterBoard(false));
    expect(api.listAllTables).not.toHaveBeenCalled();
  });
});
