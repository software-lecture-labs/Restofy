import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/lib/api";
import type { Table } from "../model/table";

const api = vi.hoisted(() => ({
  createTable: vi.fn(),
  updateTable: vi.fn(),
  setTableActive: vi.fn(),
  archiveTable: vi.fn(),
}));
vi.mock("../api/tables-api", () => api);

import { tableChanges } from "./use-table-changes";

const table: Table = { id: "1", number: "1", name: "", capacity: 2, status: "free", version: 4 };
const values = { number: "2", name: "Pencere", capacity: 6 };
const saved: Table = { ...table, ...values, version: 5 };
const store = { put: vi.fn(), refresh: vi.fn(), reload: vi.fn(), remove: vi.fn() };
const { save, setActive, archive } = tableChanges(store);

beforeEach(() => {
  for (const mock of [...Object.values(api), ...Object.values(store)]) mock.mockReset();
});

describe("saving a table", () => {
  it("shows a new table once the service has it", async () => {
    api.createTable.mockResolvedValue(saved);
    expect(await save(null, values)).toEqual({ table: saved });
    expect(api.createTable).toHaveBeenCalledWith(values);
    expect(store.put).toHaveBeenCalledWith(saved);
  });

  it("shows a change once the service has it", async () => {
    api.updateTable.mockResolvedValue(saved);
    expect(await save(table, values)).toEqual({ table: saved });
    expect(api.updateTable).toHaveBeenCalledWith(table, values);
    expect(store.put).toHaveBeenCalledWith(saved);
  });

  it("says that the number of a new table is taken", async () => {
    api.createTable.mockRejectedValue(new ApiError(409));
    expect(await save(null, values)).toEqual({ problem: { kind: "numberTaken" } });
    expect(store.put).not.toHaveBeenCalled();
  });

  it("says that the new number is taken when the table itself has not changed", async () => {
    api.updateTable.mockRejectedValue(new ApiError(409));
    store.refresh.mockResolvedValue({ table });
    expect(await save(table, values)).toEqual({ problem: { kind: "numberTaken" }, table });
  });

  it("hands over the current state when somebody else changed the table", async () => {
    const changed = { ...table, capacity: 8, version: 9 };
    api.updateTable.mockRejectedValue(new ApiError(409));
    store.refresh.mockResolvedValue({ table: changed });
    expect(await save(table, values)).toEqual({ problem: { kind: "conflict" }, table: changed });
  });

  it("does not guess the reason of a refusal when the table cannot be read", async () => {
    api.updateTable.mockRejectedValue(new ApiError(409));
    store.refresh.mockResolvedValue({ problem: { kind: "offline" } });
    expect(await save(table, values)).toEqual({ problem: { kind: "conflict" } });
  });

  it.each([0, 503])("looks whether a change without an answer (%d) has arrived", async (status) => {
    api.updateTable.mockRejectedValue(new ApiError(status));
    store.refresh.mockResolvedValue({ table: saved });
    expect(await save(table, values)).toEqual({ table: saved });
    expect(api.updateTable).toHaveBeenCalledTimes(1);
  });

  it("does not claim that a change arrived when the table is different", async () => {
    api.updateTable.mockRejectedValue(new ApiError(0));
    store.refresh.mockResolvedValue({ table: { ...saved, capacity: 3 } });
    expect(await save(table, values)).toMatchObject({ problem: { kind: "offline" } });
  });

  it("reads all tables again when it is not known whether a table was created", async () => {
    api.createTable.mockRejectedValue(new ApiError(0));
    expect(await save(null, values)).toEqual({ problem: { kind: "offline" } });
    expect(api.createTable).toHaveBeenCalledTimes(1);
    expect(store.reload).toHaveBeenCalledTimes(1);
  });

  it("reads a table again that is said not to exist any more", async () => {
    api.updateTable.mockRejectedValue(new ApiError(404));
    store.refresh.mockResolvedValue({ problem: { kind: "notFound" } });
    expect(await save(table, values)).toEqual({ problem: { kind: "notFound" } });
    expect(store.refresh).toHaveBeenCalledWith("1");
  });

  it.each([
    [401, "signedOut"],
    [403, "forbidden"],
    [429, "rateLimited"],
  ])("reads nothing again after a clear refusal (%d)", async (status, kind) => {
    api.updateTable.mockRejectedValue(new ApiError(status));
    api.createTable.mockRejectedValue(new ApiError(status));
    expect(await save(table, values)).toEqual({ problem: { kind } });
    expect(await save(null, values)).toEqual({ problem: { kind } });
    expect(store.refresh).not.toHaveBeenCalled();
    expect(store.reload).not.toHaveBeenCalled();
  });
});

describe("taking a table into or out of use", () => {
  const passive: Table = { ...table, status: "passive", version: 5 };

  it("shows it once the service has it", async () => {
    api.setTableActive.mockResolvedValue(passive);
    expect(await setActive(table, false)).toEqual({ table: passive });
    expect(api.setTableActive).toHaveBeenCalledWith(table, false);
    expect(store.put).toHaveBeenCalledWith(passive);
  });

  it("shows the current state after a refusal", async () => {
    const occupied: Table = { ...table, status: "occupied", version: 6 };
    api.setTableActive.mockRejectedValue(new ApiError(409));
    store.refresh.mockResolvedValue({ table: occupied });
    expect(await setActive(table, false)).toEqual({ problem: { kind: "conflict" }, table: occupied });
  });

  it("looks whether a change without an answer has arrived", async () => {
    api.setTableActive.mockRejectedValue(new ApiError(0));
    store.refresh.mockResolvedValueOnce({ table: passive }).mockResolvedValueOnce({ table });
    expect(await setActive(table, false)).toEqual({ table: passive });
    expect(await setActive(table, false)).toEqual({ problem: { kind: "offline" }, table });
  });
});

describe("archiving a table", () => {
  it("lets it go once the service has archived it", async () => {
    api.archiveTable.mockResolvedValue(undefined);
    expect(await archive(table)).toEqual({});
    expect(api.archiveTable).toHaveBeenCalledWith(table);
    expect(store.remove).toHaveBeenCalledWith("1");
  });

  it("hands over the current state with a refusal", async () => {
    const occupied: Table = { ...table, status: "occupied", version: 5 };
    api.archiveTable.mockRejectedValue(new ApiError(409));
    store.refresh.mockResolvedValue({ table: occupied });
    expect(await archive(table)).toEqual({ problem: { kind: "conflict" }, table: occupied });
    expect(store.remove).not.toHaveBeenCalled();
  });

  it("looks whether an archiving without an answer has arrived", async () => {
    api.archiveTable.mockRejectedValue(new ApiError(0));
    store.refresh.mockResolvedValueOnce({ problem: { kind: "notFound" } }).mockResolvedValueOnce({ table });
    expect(await archive(table)).toEqual({});
    expect(await archive(table)).toEqual({ problem: { kind: "offline" }, table });
  });

  it("does not read the table again after a refusal that says nothing about it", async () => {
    api.archiveTable.mockRejectedValue(new ApiError(403));
    expect(await archive(table)).toEqual({ problem: { kind: "forbidden" } });
    expect(store.refresh).not.toHaveBeenCalled();
  });
});
