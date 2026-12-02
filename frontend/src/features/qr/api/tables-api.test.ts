import { beforeEach, describe, expect, it, vi } from "vitest";

const apiRequest = vi.hoisted(() => vi.fn());
const withStaffSession = vi.hoisted(() => vi.fn((action: () => unknown) => action()));
vi.mock("@/shared/lib/api", () => ({ apiRequest }));
vi.mock("@/features/auth", () => ({ withStaffSession }));

import { createTable, listTables, readQrCode, readTable, setTableActive, updateTable } from "./tables-api";

const table = (id: string) => ({
  id,
  tableNumber: id,
  displayName: null,
  capacity: 2,
  operationalStatus: "AVAILABLE",
  isActive: true,
  version: 0,
});

beforeEach(() => {
  apiRequest.mockReset();
  withStaffSession.mockClear();
});

describe("listTables", () => {
  it("reads every page, each of them with the session of the person", async () => {
    apiRequest
      .mockResolvedValueOnce({ content: [table("1"), table("2")], totalPages: 2 })
      .mockResolvedValueOnce({ content: [table("3")], totalPages: 2 });

    expect((await listTables()).map(({ id }) => id)).toEqual(["1", "2", "3"]);
    expect(apiRequest.mock.calls.map(([path]) => path)).toEqual([
      "/api/v1/qr/tables?page=0&size=100&sort=tableNumber&direction=asc",
      "/api/v1/qr/tables?page=1&size=100&sort=tableNumber&direction=asc",
    ]);
    expect(withStaffSession).toHaveBeenCalledTimes(2);
  });

  it("shows a table once when it moved to another page in between", async () => {
    apiRequest
      .mockResolvedValueOnce({ content: [table("1"), table("2")], totalPages: 2 })
      .mockResolvedValueOnce({ content: [table("2")], totalPages: 2 });

    expect((await listTables()).map(({ id }) => id)).toEqual(["1", "2"]);
  });

  it("answers with nothing when there is no table yet", async () => {
    apiRequest.mockResolvedValueOnce({ content: [], totalPages: 0 });
    expect(await listTables()).toEqual([]);
    expect(apiRequest).toHaveBeenCalledTimes(1);
  });
});

describe("a single table", () => {
  const known = { id: "t/1", number: "t/1", name: "", capacity: 2, status: "free", version: 4 } as const;

  beforeEach(() => {
    apiRequest.mockResolvedValue({ ...table("t/1"), version: 5 });
  });

  it("is read by its id", async () => {
    expect(await readTable("t/1")).toEqual({ ...known, version: 5 });
    expect(apiRequest).toHaveBeenCalledWith("/api/v1/qr/tables/t%2F1");
  });

  it("is created without the name and capacity the person left out", async () => {
    expect(await createTable({ number: "7", name: "", capacity: null })).toMatchObject({ version: 5 });
    expect(apiRequest).toHaveBeenCalledWith("/api/v1/qr/tables", {
      method: "POST",
      body: { tableNumber: "7", displayName: null, capacity: null },
    });
  });

  it("is changed only from the state the person saw", async () => {
    expect(await updateTable(known, { number: "8", name: "Pencere", capacity: 6 })).toMatchObject({ version: 5 });
    expect(apiRequest).toHaveBeenCalledWith("/api/v1/qr/tables/t%2F1", {
      method: "PUT",
      body: { tableNumber: "8", displayName: "Pencere", capacity: 6, version: 4 },
    });
  });

  it("is taken into or out of use only from the state the person saw", async () => {
    expect(await setTableActive(known, false)).toMatchObject({ version: 5 });
    expect(apiRequest).toHaveBeenCalledWith("/api/v1/qr/tables/t%2F1/active", {
      method: "PATCH",
      body: { isActive: false, version: 4 },
    });
  });

  it("always uses the session of the person", async () => {
    await readTable("1");
    await createTable({ number: "7", name: "", capacity: null });
    await updateTable(known, known);
    await setTableActive(known, true);
    expect(withStaffSession).toHaveBeenCalledTimes(4);
  });
});

describe("readQrCode", () => {
  it("reads the codes of one table", async () => {
    apiRequest.mockResolvedValueOnce({ items: [{ id: "q1", status: "ACTIVE", version: 2 }] });
    expect(await readQrCode("t/1")).toEqual({ id: "q1", status: "active", version: 2 });
    expect(apiRequest).toHaveBeenCalledWith("/api/v1/qr/tables/t%2F1/qr-codes?page=0&size=20");
    expect(withStaffSession).toHaveBeenCalledTimes(1);
  });
});
