import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/lib/api";
import { aPage } from "../testing/fixtures";
import { usePage } from "./use-page";

describe("usePage", () => {
  it("reads the page of the query and reads again when the query changes", async () => {
    const load = vi.fn((query: string) => Promise.resolve(aPage([query])));
    const { result, rerender } = renderHook(({ query }) => usePage(() => load(query), query), {
      initialProps: { query: "a" },
    });

    await waitFor(() => expect(result.current.page?.items).toEqual(["a"]));

    rerender({ query: "b" });
    // The page of the old query is never shown as if it belonged to the new one.
    expect(result.current.page).toBeNull();
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.page?.items).toEqual(["b"]));
  });

  it("says why the page could not be read and recovers", async () => {
    const load = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(503, undefined, { code: "DEPENDENCY_UNAVAILABLE" }))
      .mockResolvedValueOnce(aPage(["x"]));
    const { result } = renderHook(() => usePage(load, "q"));

    await waitFor(() => expect(result.current.problem?.code).toBe("DEPENDENCY_UNAVAILABLE"));
    expect(result.current.page).toBeNull();

    await act(() => result.current.refresh());
    expect(result.current.page?.items).toEqual(["x"]);
    expect(result.current.problem).toBeNull();
  });

  it("ignores an answer that a later one has overtaken", async () => {
    let answerFirst: (page: ReturnType<typeof aPage<string>>) => void = () => {};
    const load = vi
      .fn()
      .mockReturnValueOnce(new Promise((resolve) => (answerFirst = resolve)))
      .mockResolvedValueOnce(aPage(["new"]));
    const { result } = renderHook(() => usePage(load, "q"));

    await act(() => result.current.refresh());
    await act(async () => answerFirst(aPage(["old"])));
    expect(result.current.page?.items).toEqual(["new"]);
  });
});
