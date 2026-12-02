import { beforeEach, describe, expect, it, vi } from "vitest";

const apiRequest = vi.hoisted(() => vi.fn());
const apiFile = vi.hoisted(() => vi.fn());
const withStaffSession = vi.hoisted(() => vi.fn((action: () => unknown) => action()));
vi.mock("@/shared/lib/api", () => ({ apiRequest, apiFile }));
vi.mock("@/features/auth", () => ({ withStaffSession }));

import {
  archiveTable,
  createQrCode,
  createTable,
  listTables,
  readQrCode,
  readQrImage,
  readTable,
  rotateQrCode,
  setQrCodeActive,
  setTableActive,
  updateTable,
} from "./tables-api";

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
  apiFile.mockReset();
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

  it("is archived only from the state the person saw", async () => {
    apiRequest.mockResolvedValue(undefined);
    await archiveTable(known);
    expect(apiRequest).toHaveBeenCalledWith("/api/v1/qr/tables/t%2F1?version=4", { method: "DELETE" });
  });

  it("always uses the session of the person", async () => {
    await readTable("1");
    await createTable({ number: "7", name: "", capacity: null });
    await updateTable(known, known);
    await setTableActive(known, true);
    await archiveTable(known);
    expect(withStaffSession).toHaveBeenCalledTimes(5);
  });
});

describe("readQrCode", () => {
  const codes = (totalPages: number, ...items: { id: string; status: string }[]) => ({
    items: items.map((item) => ({ ...item, version: 2 })),
    totalPages,
  });

  it("reads the codes of one table and stops once the one in use is found", async () => {
    apiRequest.mockResolvedValueOnce(codes(3, { id: "q1", status: "ACTIVE" }));
    expect(await readQrCode("t/1")).toEqual({ id: "q1", status: "active", version: 2 });
    expect(apiRequest).toHaveBeenCalledTimes(1);
    expect(apiRequest).toHaveBeenCalledWith("/api/v1/qr/tables/t%2F1/qr-codes?page=0&size=100");
    expect(withStaffSession).toHaveBeenCalledTimes(1);
  });

  it("looks through every page for the code in use, past revoked and switched-off ones", async () => {
    apiRequest
      .mockResolvedValueOnce(codes(3, { id: "q9", status: "INACTIVE" }, { id: "q8", status: "REVOKED" }))
      .mockResolvedValueOnce(codes(3, { id: "q7", status: "REVOKED" }))
      .mockResolvedValueOnce(codes(3, { id: "q6", status: "ACTIVE" }));
    expect(await readQrCode("t1")).toEqual({ id: "q6", status: "active", version: 2 });
    expect(apiRequest).toHaveBeenLastCalledWith("/api/v1/qr/tables/t1/qr-codes?page=2&size=100");
    expect(withStaffSession).toHaveBeenCalledTimes(3);
  });

  it("shows the newest switched-off code when none is in use, and nothing when all are revoked", async () => {
    apiRequest
      .mockResolvedValueOnce(codes(2, { id: "q8", status: "REVOKED" }, { id: "q7", status: "INACTIVE" }))
      .mockResolvedValueOnce(codes(2, { id: "q6", status: "INACTIVE" }));
    expect(await readQrCode("t1")).toEqual({ id: "q7", status: "inactive", version: 2 });
    apiRequest.mockResolvedValueOnce(codes(1, { id: "q5", status: "REVOKED" }));
    expect(await readQrCode("t1")).toBeNull();
    apiRequest.mockResolvedValueOnce(codes(0));
    expect(await readQrCode("t1")).toBeNull();
  });
});

describe("the QR code of a table", () => {
  const code = { id: "q/1", status: "active", version: 3 } as const;
  const created = {
    id: "q2",
    restaurantId: "r1",
    tableId: "t/1",
    status: "ACTIVE",
    version: 0,
    issuedAt: "2026-12-02T10:00:00Z",
    expiresAt: null,
    qrToken: "secret-token",
  };

  it("is created without keeping the secret inside it", async () => {
    apiRequest.mockResolvedValueOnce(created);
    const made = await createQrCode("t/1");
    expect(made).toEqual({ id: "q2", status: "active", version: 0 });
    expect(JSON.stringify(made)).not.toContain("secret-token");
    expect(apiRequest).toHaveBeenCalledWith("/api/v1/qr/tables/t%2F1/qr-codes", { method: "POST" });
  });

  it("is replaced by a new one only from the state the person saw", async () => {
    apiRequest.mockResolvedValueOnce(created);
    const made = await rotateQrCode("t/1", code);
    expect(made).toEqual({ id: "q2", status: "active", version: 0 });
    expect(JSON.stringify(made)).not.toContain("secret-token");
    expect(apiRequest).toHaveBeenCalledWith("/api/v1/qr/tables/t%2F1/qr-codes/q%2F1/rotate", {
      method: "POST",
      body: { version: 3 },
    });
  });

  it("is switched off and on only from the state the person saw", async () => {
    apiRequest.mockResolvedValueOnce({ id: "q/1", status: "INACTIVE", version: 4 });
    expect(await setQrCodeActive("t/1", code, false)).toEqual({ id: "q/1", status: "inactive", version: 4 });
    expect(apiRequest).toHaveBeenCalledWith("/api/v1/qr/tables/t%2F1/qr-codes/q%2F1/active", {
      method: "PATCH",
      body: { isActive: false, version: 3 },
    });
  });

  it("is read as an image to look at or to download", async () => {
    const image = new Blob(["png"]);
    apiFile.mockResolvedValue(image);
    expect(await readQrImage("t/1", code, "image")).toBe(image);
    expect(await readQrImage("t/1", code, "download")).toBe(image);
    expect(apiFile.mock.calls.map(([path]) => path)).toEqual([
      "/api/v1/qr/tables/t%2F1/qr-codes/q%2F1/image",
      "/api/v1/qr/tables/t%2F1/qr-codes/q%2F1/download",
    ]);
  });

  it("is always handled with the session of the person", async () => {
    apiRequest.mockResolvedValue(created);
    await createQrCode("t/1");
    await rotateQrCode("t/1", code);
    await setQrCodeActive("t/1", code, true);
    await readQrImage("t/1", code, "image");
    expect(withStaffSession).toHaveBeenCalledTimes(4);
  });
});
