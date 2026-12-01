import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/lib/api";
import type { Table } from "../model/table";

const listTables = vi.hoisted(() => vi.fn());
vi.mock("../api/tables-api", () => ({ listTables }));

import { useTables } from "./use-tables";

const table = (id: string): Table => ({ id, number: id, name: "", capacity: 2, status: "free", version: 0 });
const ids = (tables: readonly Table[] | null) => tables?.map(({ id }) => id);

beforeEach(() => {
  listTables.mockReset();
});

describe("useTables", () => {
  it("reads the tables when the screen opens", async () => {
    listTables.mockResolvedValue([table("1")]);
    const { result } = renderHook(useTables);

    expect(result.current).toMatchObject({ tables: null, problem: null, busy: true, revision: 0 });
    await waitFor(() => expect(result.current.busy).toBe(false));
    expect(ids(result.current.tables)).toEqual(["1"]);
    expect(result.current.revision).toBe(1);
  });

  it("says why the tables could not be read", async () => {
    listTables.mockRejectedValue(new ApiError(503));
    const { result } = renderHook(useTables);

    await waitFor(() => expect(result.current.problem).toEqual({ kind: "unavailable" }));
    expect(result.current).toMatchObject({ tables: null, busy: false, revision: 0 });
  });

  it("keeps the tables it has when reading them again fails, and recovers", async () => {
    listTables
      .mockResolvedValueOnce([table("1")])
      .mockRejectedValueOnce(new ApiError(0))
      .mockResolvedValueOnce([table("2")]);
    const { result } = renderHook(useTables);
    await waitFor(() => expect(result.current.busy).toBe(false));

    act(() => result.current.reload());
    expect(result.current.busy).toBe(true);
    await waitFor(() => expect(result.current.problem).toEqual({ kind: "offline" }));
    expect(ids(result.current.tables)).toEqual(["1"]);

    act(() => result.current.reload());
    await waitFor(() => expect(ids(result.current.tables)).toEqual(["2"]));
    expect(result.current).toMatchObject({ problem: null, busy: false, revision: 2 });
  });

  it("ignores an answer that a later one has overtaken", async () => {
    let answerFirst: (tables: Table[]) => void = () => {};
    listTables
      .mockReturnValueOnce(new Promise<Table[]>((resolve) => (answerFirst = resolve)))
      .mockResolvedValueOnce([table("new")]);
    const { result } = renderHook(useTables);

    act(() => result.current.reload());
    await waitFor(() => expect(ids(result.current.tables)).toEqual(["new"]));
    await act(async () => answerFirst([table("old")]));
    expect(ids(result.current.tables)).toEqual(["new"]);
  });
});
