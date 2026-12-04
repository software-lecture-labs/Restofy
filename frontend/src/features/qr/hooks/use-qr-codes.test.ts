import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/lib/api";

const readQrCode = vi.hoisted(() => vi.fn());
vi.mock("../api/tables-api", () => ({ readQrCode }));

import { useQrCodes } from "./use-qr-codes";

type Props = { ids: string[]; enabled?: boolean; revision?: number };
const code = (status: "active" | "inactive") => ({ id: `qr-${status}`, status, version: 0 });
const open = (initialProps: Props) =>
  renderHook(({ ids, enabled = true, revision = 1 }: Props) => useQrCodes(ids, { enabled, revision }), {
    initialProps,
  });

beforeEach(() => {
  readQrCode.mockReset();
});

describe("useQrCodes", () => {
  it("reads the code of every shown table", async () => {
    readQrCode.mockImplementation(async (id: string) => (id === "1" ? code("active") : null));
    const { result } = open({ ids: ["1", "2"] });

    expect(result.current.codeOf("1")).toBe("loading");
    await waitFor(() => expect(result.current.codeOf("1")).toEqual(code("active")));
    expect(result.current.codeOf("2")).toBeNull();
  });

  it("says when a code could not be read without hiding the others", async () => {
    readQrCode.mockImplementation(async (id: string) => {
      if (id === "1") throw new ApiError(503);
      return code("inactive");
    });
    const { result } = open({ ids: ["1", "2"] });

    await waitFor(() => expect(result.current.codeOf("1")).toBe("unknown"));
    expect(result.current.codeOf("2")).toEqual(code("inactive"));
  });

  it("asks nothing for a person who may not see the codes", () => {
    open({ ids: ["1"], enabled: false });
    expect(readQrCode).not.toHaveBeenCalled();
  });

  it("asks only for tables it has not asked yet", async () => {
    readQrCode.mockResolvedValue(null);
    const { result, rerender } = open({ ids: ["1", "2"] });
    await waitFor(() => expect(result.current.codeOf("2")).toBeNull());

    rerender({ ids: ["2", "3"] });
    await waitFor(() => expect(result.current.codeOf("3")).toBeNull());
    rerender({ ids: ["1", "2"] });
    expect(readQrCode.mock.calls.map(([id]) => id)).toEqual(["1", "2", "3"]);
  });

  it("asks again after the tables were read again and shows the old answer meanwhile", async () => {
    readQrCode.mockResolvedValueOnce(code("active")).mockResolvedValueOnce(code("inactive"));
    const { result, rerender } = open({ ids: ["1"] });
    await waitFor(() => expect(result.current.codeOf("1")).toEqual(code("active")));

    rerender({ ids: ["1"], revision: 2 });
    expect(result.current.codeOf("1")).toEqual(code("active"));
    await waitFor(() => expect(result.current.codeOf("1")).toEqual(code("inactive")));
  });

  it("ignores an answer from before the tables were read again", async () => {
    let answerFirst: (value: unknown) => void = () => {};
    readQrCode
      .mockReturnValueOnce(new Promise((resolve) => (answerFirst = resolve)))
      .mockResolvedValueOnce(code("inactive"));
    const { result, rerender } = open({ ids: ["1"] });
    rerender({ ids: ["1"], revision: 2 });
    await waitFor(() => expect(result.current.codeOf("1")).toEqual(code("inactive")));

    await act(async () => answerFirst(code("active")));
    expect(result.current.codeOf("1")).toEqual(code("inactive"));
  });

  it("reads one code again on demand", async () => {
    readQrCode.mockResolvedValueOnce(code("active")).mockResolvedValueOnce(code("inactive"));
    const { result } = open({ ids: ["1"] });
    await waitFor(() => expect(result.current.codeOf("1")).toEqual(code("active")));

    await act(async () => expect(await result.current.refresh("1")).toBe(true));
    expect(result.current.codeOf("1")).toEqual(code("inactive"));
    expect(readQrCode).toHaveBeenCalledTimes(2);
  });

  it("says when a code could not be read again", async () => {
    readQrCode.mockResolvedValueOnce(code("active")).mockRejectedValueOnce(new Error("503"));
    const { result } = open({ ids: ["1"] });
    await waitFor(() => expect(result.current.codeOf("1")).toEqual(code("active")));
    await act(async () => expect(await result.current.refresh("1")).toBe(false));
    expect(result.current.codeOf("1")).toBe("unknown");
  });

  it("keeps the newest answer when an older one comes later", async () => {
    let answerFirst: (value: unknown) => void = () => {};
    readQrCode
      .mockReturnValueOnce(new Promise((resolve) => (answerFirst = resolve)))
      .mockResolvedValueOnce(code("inactive"));
    const { result } = open({ ids: ["1"] });
    await act(() => result.current.refresh("1"));
    await act(async () => answerFirst(code("active")));
    expect(result.current.codeOf("1")).toEqual(code("inactive"));
  });

  it("never asks on demand for a person who may not see the codes", async () => {
    const { result } = open({ ids: ["1"], enabled: false });
    await act(async () => expect(await result.current.refresh("1")).toBe(true));
    expect(readQrCode).not.toHaveBeenCalled();
  });

  it("takes the code the service answered a change with, over a reading still on its way", async () => {
    let answerReading: (value: unknown) => void = () => {};
    readQrCode.mockReturnValueOnce(new Promise((resolve) => (answerReading = resolve)));
    const { result } = open({ ids: ["1"] });

    act(() => result.current.put("1", code("active")));
    expect(result.current.codeOf("1")).toEqual(code("active"));
    await act(async () => answerReading(null));
    expect(result.current.codeOf("1")).toEqual(code("active"));
  });
});
