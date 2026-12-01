import { beforeEach, describe, expect, it, vi } from "vitest";

const apiRequest = vi.hoisted(() => vi.fn());
const withStaffSession = vi.hoisted(() => vi.fn((action: () => unknown) => action()));
vi.mock("@/shared/lib/api", () => ({ apiRequest }));
vi.mock("@/features/auth", () => ({ withStaffSession }));

import { listTables, readQrCode } from "./tables-api";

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

describe("readQrCode", () => {
  it("reads the codes of one table", async () => {
    apiRequest.mockResolvedValueOnce({ items: [{ id: "q1", status: "ACTIVE", version: 2 }] });
    expect(await readQrCode("t/1")).toEqual({ id: "q1", status: "active", version: 2 });
    expect(apiRequest).toHaveBeenCalledWith("/api/v1/qr/tables/t%2F1/qr-codes?page=0&size=20");
    expect(withStaffSession).toHaveBeenCalledTimes(1);
  });
});
