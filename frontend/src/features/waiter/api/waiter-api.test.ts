import { beforeEach, describe, expect, it, vi } from "vitest";

const apiRequest = vi.hoisted(() => vi.fn());
const withStaffSession = vi.hoisted(() => vi.fn((action: () => unknown) => action()));
vi.mock("@/shared/lib/api", () => ({ apiRequest }));
vi.mock("@/features/auth", () => ({ withStaffSession }));

import * as api from "./waiter-api";

const page = (items: { id: string }[], totalPages = 1) => ({ items, page: 0, size: 100, totalElements: 0, totalPages });
const paths = () => apiRequest.mock.calls.map(([path]) => path);

beforeEach(() => {
  apiRequest.mockReset();
  withStaffSession.mockClear();
});

describe("reads", () => {
  it("reads every page of the tables with the session of the person", async () => {
    apiRequest.mockResolvedValueOnce(page([{ id: "a" }, { id: "b" }], 2)).mockResolvedValueOnce(page([{ id: "b" }], 2));

    expect((await api.listAllTables()).map(({ id }) => id)).toEqual(["a", "b"]);
    expect(paths()).toEqual(["/api/v1/waiters/tables?page=0&size=100", "/api/v1/waiters/tables?page=1&size=100"]);
    expect(withStaffSession).toHaveBeenCalledTimes(2);
  });

  it("stops after a bounded number of pages", async () => {
    apiRequest.mockResolvedValue(page([{ id: "a" }], 1000));
    await api.listAllTables();
    expect(apiRequest).toHaveBeenCalledTimes(10);
  });

  it("asks for the open calls oldest first and repeats the status parameter", async () => {
    apiRequest.mockResolvedValueOnce(page([]));
    await api.listOpenCalls();
    expect(paths()).toEqual([
      "/api/v1/waiters/calls?status=OPEN&status=CLAIMED&sort=CREATED_ASC&page=0&size=100",
    ]);
  });

  it("asks for the delivery queue", async () => {
    apiRequest.mockResolvedValueOnce(page([]));
    await api.listAwaitingDelivery();
    expect(paths()).toEqual(["/api/v1/waiters/orders?view=AWAITING_DELIVERY&page=0&size=100"]);
  });

  it("leaves out the filters that are not set and encodes the ids", async () => {
    apiRequest.mockResolvedValue(page([]));
    await api.listOrders({ view: "CANCELLED", tableId: "t/1", sessionScope: "ALL", page: 2, size: 20 });
    await api.listCalls({ type: ["BILL", "HELP"], tableId: undefined, createdFrom: "2026-12-02T00:00:00Z" });
    await api.listTables({ status: "OCCUPIED", hasActiveOrder: false });
    await api.listTableOrders("t 1", { view: "ACTIVE" });
    await api.readTable("t?1");
    await api.readOrder("o#1");
    await api.readCall("c1");
    await api.readServeCommand("o1", "k1");
    await api.readTableCommand("t1", "k1");

    expect(paths()).toEqual([
      "/api/v1/waiters/orders?view=CANCELLED&tableId=t%2F1&sessionScope=ALL&page=2&size=20",
      "/api/v1/waiters/calls?type=BILL&type=HELP&createdFrom=2026-12-02T00%3A00%3A00Z",
      "/api/v1/waiters/tables?status=OCCUPIED&hasActiveOrder=false",
      "/api/v1/waiters/tables/t%201/orders?view=ACTIVE",
      "/api/v1/waiters/tables/t%3F1",
      "/api/v1/waiters/orders/o%231",
      "/api/v1/waiters/calls/c1",
      "/api/v1/waiters/orders/o1/served-commands/k1",
      "/api/v1/waiters/tables/t1/commands/k1",
    ]);
  });

  it("reads a path without parameters as it is", async () => {
    apiRequest.mockResolvedValue(page([]));
    await api.listCalls();
    expect(paths()).toEqual(["/api/v1/waiters/calls"]);
  });
});

describe("commands", () => {
  it.each([
    [
      "claim",
      () => api.claimCall("c1", 3, "key-1"),
      "/api/v1/waiters/calls/c1/claim",
      { expectedVersion: 3 },
    ],
    [
      "resolve",
      () => api.resolveCall("c1", 4, "key-1"),
      "/api/v1/waiters/calls/c1/resolve",
      { expectedVersion: 4 },
    ],
    [
      "serve",
      () => api.serveOrder("o1", { tableSessionId: "s1", expectedVersion: 5 }, "key-1"),
      "/api/v1/waiters/orders/o1/served",
      { tableSessionId: "s1", expectedVersion: 5 },
    ],
    [
      "close",
      () => api.closeTable("t1", "s1", { expectedVersion: 2, reason: "Gitti" }, "key-1"),
      "/api/v1/waiters/tables/t1/sessions/s1/close",
      { expectedVersion: 2, reason: "Gitti" },
    ],
    [
      "clean",
      () => api.markTableCleaned("t1", 8, "key-1"),
      "/api/v1/waiters/tables/t1/cleaned",
      { expectedVersion: 8 },
    ],
  ])("%s sends its body with the Idempotency-Key", async (_, run, path, body) => {
    apiRequest.mockResolvedValueOnce({});
    await run();
    expect(apiRequest).toHaveBeenCalledWith(path, { method: "POST", body, headers: { "Idempotency-Key": "key-1" } });
    expect(withStaffSession).toHaveBeenCalledOnce();
  });
});
