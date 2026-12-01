import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useRemote } from "./use-remote";

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

describe("useRemote", () => {
  it("is loading, then has the data", async () => {
    const { result } = renderHook(() => useRemote("k", () => Promise.resolve("x")));
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.data).toBe("x"));
    expect(result.current.loading).toBe(false);
  });

  it("keeps the error and reloads on request", async () => {
    let calls = 0;
    const load = () => (++calls === 1 ? Promise.reject(new Error("no")) : Promise.resolve("ok"));
    const { result } = renderHook(() => useRemote("k", load));
    await waitFor(() => expect(result.current.error).toBeInstanceOf(Error));
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.data).toBe("ok"));
    expect(result.current.error).toBeUndefined();
  });

  it("ignores the answer of an older key that arrives late", async () => {
    const first = deferred<string>();
    const second = deferred<string>();
    const loads: Record<string, () => Promise<string>> = { a: () => first.promise, b: () => second.promise };
    const { result, rerender } = renderHook(({ k }) => useRemote(k, loads[k]), { initialProps: { k: "a" } });
    rerender({ k: "b" });
    expect(result.current.loading).toBe(true);
    await act(async () => {
      second.resolve("B");
      await second.promise;
    });
    await act(async () => {
      first.resolve("A");
      await first.promise;
    });
    expect(result.current.data).toBe("B");
  });
});
