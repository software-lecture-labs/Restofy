import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/lib/api";

const api = vi.hoisted(() => ({ listOrders: vi.fn() }));
vi.mock("../api/kitchen-api", () => api);

import { REFRESH_MS, useKitchenOrders } from "./use-kitchen-orders";

const page = (count: number) => ({ content: [], page: 0, size: 20, totalElements: count, totalPages: 1 });

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
}

async function pass(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  api.listOrders.mockReset().mockResolvedValue(page(1));
  setVisibility("visible");
});

afterEach(() => {
  vi.useRealTimers();
  setVisibility("visible");
});

describe("useKitchenOrders", () => {
  it("reads the open queue when shown and again every refresh interval", async () => {
    const { result } = renderHook(() => useKitchenOrders("ACTIVE", 0));
    expect(result.current.busy).toBe(true);
    await pass(0);
    expect(result.current.page?.totalElements).toBe(1);
    expect(result.current.live).toBe(true);

    await pass(REFRESH_MS);
    await pass(REFRESH_MS);
    expect(api.listOrders).toHaveBeenCalledTimes(3);
    expect(api.listOrders).toHaveBeenLastCalledWith("ACTIVE", 0);
  });

  it("reads the history once and only on demand", async () => {
    const { result } = renderHook(() => useKitchenOrders("READY", 0));
    await pass(REFRESH_MS * 3);
    expect(api.listOrders).toHaveBeenCalledTimes(1);
    expect(result.current.live).toBe(false);

    await act(() => result.current.reload());
    expect(api.listOrders).toHaveBeenCalledTimes(2);
  });

  it("asks nothing while the tab is hidden and reads once when it comes back", async () => {
    renderHook(() => useKitchenOrders("ACTIVE", 0));
    await pass(0);
    setVisibility("hidden");
    await pass(REFRESH_MS * 3);
    expect(api.listOrders).toHaveBeenCalledTimes(1);

    setVisibility("visible");
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(api.listOrders).toHaveBeenCalledTimes(2);
  });

  it("stops reading after a rate limit until the service's Retry-After has passed", async () => {
    const { result } = renderHook(() => useKitchenOrders("ACTIVE", 0));
    await pass(0);
    api.listOrders.mockRejectedValueOnce(new ApiError(429, { retryAfterSeconds: 45 }));
    await pass(REFRESH_MS);
    expect(result.current.problem).toEqual({ kind: "rateLimited", retryAfter: 45 });
    // The list read before the refusal stays on the screen.
    expect(result.current.page?.totalElements).toBe(1);

    // Refused at 20 s with 45 s to wait: the rounds at 40 s and 60 s ask nothing, the one at 80 s reads again.
    await pass(REFRESH_MS * 2);
    expect(api.listOrders).toHaveBeenCalledTimes(2);
    await pass(REFRESH_MS);
    expect(api.listOrders).toHaveBeenCalledTimes(3);
    expect(result.current.problem).toBeNull();
  });

  it("never starts a reading while the previous one is still on its way", async () => {
    renderHook(() => useKitchenOrders("ACTIVE", 0));
    await pass(0);
    api.listOrders.mockReturnValue(new Promise(() => undefined));
    await pass(REFRESH_MS * 4);
    expect(api.listOrders).toHaveBeenCalledTimes(2);
  });

  it("does not show another status's page for a newly chosen status", async () => {
    const { result, rerender } = renderHook(({ filter }) => useKitchenOrders(filter, 0), {
      initialProps: { filter: "ACTIVE" as "ACTIVE" | "READY" },
    });
    await pass(0);
    api.listOrders.mockReturnValue(new Promise(() => undefined));
    rerender({ filter: "READY" });
    expect(result.current.page).toBeNull();
    expect(result.current.busy).toBe(true);
  });
});
