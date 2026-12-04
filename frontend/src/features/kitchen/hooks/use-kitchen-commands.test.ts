import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/lib/api";
import { useKitchenCommands } from "./use-kitchen-commands";

afterEach(() => {
  vi.useRealTimers();
});

describe("useKitchenCommands", () => {
  it("sends a command once while it is on its way", async () => {
    const { result } = renderHook(() => useKitchenCommands());
    let finish!: (value: string) => void;
    const action = vi.fn(() => new Promise<string>((resolve) => (finish = resolve)));

    let first!: Promise<unknown>;
    act(() => {
      first = result.current.run("start:1", action);
    });
    expect(result.current.running("start:1")).toBe(true);
    let second: unknown;
    await act(async () => {
      second = await result.current.run("start:1", action);
    });
    expect(second).toEqual({ ok: false, problem: { kind: "conflict" } });
    expect(action).toHaveBeenCalledTimes(1);

    await act(async () => {
      finish("done");
      await first;
    });
    expect(result.current.running("start:1")).toBe(false);
  });

  it("repeats a command whose outcome is unknown with the same key, and a known one with a new key", async () => {
    const { result } = renderHook(() => useKitchenCommands());
    const keys: string[] = [];
    const lost = vi.fn((key: string) => {
      keys.push(key);
      return Promise.reject(new ApiError(0));
    });
    const accepted = vi.fn((key: string) => {
      keys.push(key);
      return Promise.resolve("ok");
    });

    await act(async () => {
      await result.current.run("ready:1", lost);
    });
    await act(async () => {
      await result.current.run("ready:1", (key) => {
        keys.push(key);
        return Promise.reject(new ApiError(429, { retryAfterSeconds: 0 }));
      });
    });
    await act(async () => {
      expect(await result.current.run("ready:1", accepted)).toEqual({ ok: true, value: "ok" });
    });
    await act(async () => {
      await result.current.run("ready:1", accepted);
    });
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).toBe(keys[0]);
    expect(keys[3]).not.toBe(keys[0]);
  });

  it("holds every command back for the Retry-After of a rate limit and never repeats one by itself", async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useKitchenCommands());
    const refused = vi.fn(() => Promise.reject(new ApiError(429, { retryAfterSeconds: 3 })));

    await act(async () => {
      expect(await result.current.run("start:1", refused)).toEqual({
        ok: false,
        problem: { kind: "rateLimited", retryAfter: 3 },
      });
    });
    expect(result.current.waitSeconds).toBe(3);

    const other = vi.fn(() => Promise.resolve("ok"));
    await act(async () => {
      expect((await result.current.run("ready:2", other)).ok).toBe(false);
    });
    expect(other).not.toHaveBeenCalled();

    // The countdown renders once a second, as it does on the screen.
    for (const left of [2, 1, 0]) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(result.current.waitSeconds).toBe(left);
    }
    expect(refused).toHaveBeenCalledTimes(1);
    await act(async () => {
      expect(await result.current.run("ready:2", other)).toEqual({ ok: true, value: "ok" });
    });
  });
});
