import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePolling } from "./use-polling";

function setVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
}

beforeEach(() => {
  vi.useFakeTimers();
  setVisibility("visible");
});

afterEach(() => {
  vi.useRealTimers();
  setVisibility("visible");
});

describe("usePolling", () => {
  it("calls the function on every interval while the tab is visible", () => {
    const tick = vi.fn();
    renderHook(() => usePolling(tick, 1000, true));

    vi.advanceTimersByTime(3000);

    expect(tick).toHaveBeenCalledTimes(3);
  });

  it("asks nothing while the tab is hidden, and once more when it comes back", () => {
    const tick = vi.fn();
    renderHook(() => usePolling(tick, 1000, true));

    setVisibility("hidden");
    vi.advanceTimersByTime(3000);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(tick).not.toHaveBeenCalled();

    setVisibility("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(tick).toHaveBeenCalledTimes(1);
  });

  it("does nothing while disabled", () => {
    const tick = vi.fn();
    renderHook(() => usePolling(tick, 1000, false));

    vi.advanceTimersByTime(5000);

    expect(tick).not.toHaveBeenCalled();
  });

  it("stops on unmount and always calls the latest function", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender, unmount } = renderHook(({ tick }) => usePolling(tick, 1000, true), { initialProps: { tick: first } });

    rerender({ tick: second });
    vi.advanceTimersByTime(1000);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);

    unmount();
    vi.advanceTimersByTime(3000);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(second).toHaveBeenCalledTimes(1);
  });
});
