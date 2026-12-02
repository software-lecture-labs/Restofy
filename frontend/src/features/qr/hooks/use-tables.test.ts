import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/lib/api";
import type { Table } from "../model/table";

const listTables = vi.hoisted(() => vi.fn());
const readTable = vi.hoisted(() => vi.fn());
vi.mock("../api/tables-api", () => ({ listTables, readTable }));

import { useTables } from "./use-tables";

const table = (id: string): Table => ({ id, number: id, name: "", capacity: 2, status: "free", version: 0 });
const ids = (tables: readonly Table[] | null) => tables?.map(({ id }) => id);

beforeEach(() => {
  listTables.mockReset();
  readTable.mockReset();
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

    act(() => void result.current.reload());
    expect(result.current.busy).toBe(true);
    await waitFor(() => expect(result.current.problem).toEqual({ kind: "offline" }));
    expect(ids(result.current.tables)).toEqual(["1"]);

    act(() => void result.current.reload());
    await waitFor(() => expect(ids(result.current.tables)).toEqual(["2"]));
    expect(result.current).toMatchObject({ problem: null, busy: false, revision: 2 });
  });

  it("ignores an answer that a later one has overtaken", async () => {
    let answerFirst: (tables: Table[]) => void = () => {};
    listTables
      .mockReturnValueOnce(new Promise<Table[]>((resolve) => (answerFirst = resolve)))
      .mockResolvedValueOnce([table("new")]);
    const { result } = renderHook(useTables);

    act(() => void result.current.reload());
    await waitFor(() => expect(ids(result.current.tables)).toEqual(["new"]));
    await act(async () => answerFirst([table("old")]));
    expect(ids(result.current.tables)).toEqual(["new"]);
  });

  describe("one table", () => {
    const opened = async (tables: Table[]) => {
      listTables.mockResolvedValueOnce(tables);
      const { result } = renderHook(useTables);
      await waitFor(() => expect(result.current.busy).toBe(false));
      return result;
    };

    it("takes the place of the one it had", async () => {
      const result = await opened([table("1"), table("2")]);
      act(() => result.current.put({ ...table("2"), capacity: 9, version: 1 }));
      expect(result.current.tables).toEqual([table("1"), { ...table("2"), capacity: 9, version: 1 }]);
      expect(result.current.revision).toBe(1);
    });

    it("is added when it is new", async () => {
      const result = await opened([table("1")]);
      act(() => result.current.put(table("2")));
      expect(ids(result.current.tables)).toEqual(["1", "2"]);
    });

    it("never goes back to an older state", async () => {
      const result = await opened([{ ...table("1"), version: 3 }]);
      act(() => result.current.put({ ...table("1"), version: 2 }));
      expect(result.current.tables?.[0].version).toBe(3);
    });

    it("is read again on demand", async () => {
      const result = await opened([table("1")]);
      readTable.mockResolvedValue({ ...table("1"), status: "occupied" });
      let answer: unknown;
      await act(async () => {
        answer = await result.current.refresh("1");
      });
      expect(answer).toEqual({ table: { ...table("1"), status: "occupied" } });
      expect(result.current.tables?.[0].status).toBe("occupied");
    });

    it("stays as it was when it could not be read", async () => {
      const result = await opened([table("1")]);
      readTable.mockRejectedValue(new ApiError(503));
      let answer: unknown;
      await act(async () => {
        answer = await result.current.refresh("1");
      });
      expect(answer).toEqual({ problem: { kind: "unavailable" } });
      expect(ids(result.current.tables)).toEqual(["1"]);
    });

    it("leaves the screen when it does not exist any more", async () => {
      const result = await opened([table("1"), table("2")]);
      readTable.mockRejectedValue(new ApiError(404));
      await act(async () => {
        await result.current.refresh("1");
      });
      expect(ids(result.current.tables)).toEqual(["2"]);
    });

    it("leaves the screen once it was archived", async () => {
      const result = await opened([table("1"), table("2")]);
      act(() => result.current.remove("1"));
      expect(ids(result.current.tables)).toEqual(["2"]);
      expect(listTables).toHaveBeenCalledTimes(1);
    });

    it("does not come back with a reading of all tables that began before it was archived", async () => {
      const result = await opened([table("1"), table("2")]);
      let answerOld: (tables: Table[]) => void = () => {};
      listTables
        .mockReturnValueOnce(new Promise<Table[]>((resolve) => (answerOld = resolve)))
        .mockResolvedValueOnce([table("1")]);
      act(() => void result.current.reload());
      await act(async () => result.current.remove("2"));
      await act(async () => answerOld([table("1"), table("2")]));
      expect(ids(result.current.tables)).toEqual(["1"]);
      expect(listTables).toHaveBeenCalledTimes(3);
    });

    it("is not lost to a reading of all tables that began before it changed", async () => {
      const result = await opened([table("1")]);
      let answerOld: (tables: Table[]) => void = () => {};
      listTables
        .mockReturnValueOnce(new Promise<Table[]>((resolve) => (answerOld = resolve)))
        .mockResolvedValueOnce([table("1"), table("2")]);
      act(() => void result.current.reload());
      await act(async () => result.current.put(table("2")));
      await act(async () => answerOld([table("1")]));
      expect(ids(result.current.tables)).toEqual(["1", "2"]);
      expect(result.current.busy).toBe(false);
      expect(listTables).toHaveBeenCalledTimes(3);
    });
  });
});
