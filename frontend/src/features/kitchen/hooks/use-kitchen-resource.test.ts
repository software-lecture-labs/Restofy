import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useKitchenResource } from "./use-kitchen-resource";

/** A read the test answers by hand, to hold it "on its way". */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

describe("useKitchenResource", () => {
  it("reads once more after a reload asked for while a read was on its way, so a change is not lost", async () => {
    const pending = deferred<string>();
    const read = vi.fn<() => Promise<string>>()
      .mockResolvedValueOnce("initial")
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce("after the change");
    const { result } = renderHook(() => useKitchenResource("catalog", read));
    await waitFor(() => expect(result.current.value).toBe("initial"));

    // The person presses Refresh; while that read is on its way, a product is reopened and asks for a reload.
    let refresh!: Promise<void>;
    act(() => {
      refresh = result.current.reload();
    });
    await act(() => result.current.reload());
    expect(read).toHaveBeenCalledTimes(2);

    // The earlier read answers with the list from before the change: it must not stay on the screen.
    await act(async () => {
      pending.resolve("before the change");
      await refresh;
    });
    expect(read).toHaveBeenCalledTimes(3);
    expect(result.current.value).toBe("after the change");
    expect(result.current.busy).toBe(false);
  });

  it("makes one follow-up read however many reloads arrive during a read", async () => {
    const pending = deferred<string>();
    const read = vi.fn<() => Promise<string>>()
      .mockResolvedValueOnce("initial")
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValue("latest");
    const { result } = renderHook(() => useKitchenResource("catalog", read));
    await waitFor(() => expect(result.current.value).toBe("initial"));

    let refresh!: Promise<void>;
    act(() => {
      refresh = result.current.reload();
    });
    await act(async () => {
      await result.current.reload();
      await result.current.reload();
      await result.current.reload();
    });
    await act(async () => {
      pending.resolve("stale");
      await refresh;
    });
    expect(read).toHaveBeenCalledTimes(3);
    expect(result.current.value).toBe("latest");
  });

  it("shows the current filter's list when a reload held from before a filter change runs afterwards", async () => {
    const read = vi.fn<(filter: string) => Promise<string>>((filter) => Promise.resolve(`${filter} list`));
    const { result, rerender } = renderHook(({ filter }) => useKitchenResource(filter, () => read(filter)), {
      initialProps: { filter: "1 December" },
    });
    await waitFor(() => expect(result.current.value).toBe("1 December list"));
    // A waste entry is sent with this reload; while it is on its way the person picks another day.
    const heldByTheCommand = result.current.reload;
    rerender({ filter: "2 December" });
    await waitFor(() => expect(result.current.value).toBe("2 December list"));

    read.mockImplementation((filter) => Promise.resolve(`${filter} list with the new entry`));
    await act(() => heldByTheCommand());

    expect(read).toHaveBeenLastCalledWith("2 December");
    expect(result.current.value).toBe("2 December list with the new entry");
    expect(result.current.busy).toBe(false);
  });

  it("drops the answer of other filters and does not repeat their read", async () => {
    const pending = deferred<string>();
    const read = vi.fn<() => Promise<string>>().mockReturnValueOnce(pending.promise).mockResolvedValue("ready list");
    const { result, rerender } = renderHook(({ key }) => useKitchenResource(key, read), {
      initialProps: { key: "OUT_OF_STOCK" },
    });
    rerender({ key: "AVAILABLE" });
    await waitFor(() => expect(result.current.value).toBe("ready list"));

    await act(async () => {
      pending.resolve("out of stock list");
      await pending.promise;
    });
    expect(result.current.value).toBe("ready list");
    expect(read).toHaveBeenCalledTimes(2);
  });
});
