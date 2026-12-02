import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCountUp } from "./use-count-up";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("useCountUp", () => {
  it("shows the number at once without motion", () => {
    expect(renderHook(() => useCountUp(28, false)).result.current).toBe(28);
  });

  it("fills up from zero and stops at the number", () => {
    const { result } = renderHook(() => useCountUp(28, true));
    expect(result.current).toBe(0);
    act(() => vi.advanceTimersByTime(300));
    expect(result.current).toBeGreaterThan(0);
    expect(result.current).toBeLessThan(28);
    act(() => vi.advanceTimersByTime(1000));
    expect(result.current).toBe(28);
  });

  it("does not count again when the number changes later", () => {
    const { result, rerender } = renderHook(({ target }) => useCountUp(target, true), { initialProps: { target: 4 } });
    act(() => vi.advanceTimersByTime(1000));
    rerender({ target: 9 });
    expect(result.current).toBe(9);
  });
});
