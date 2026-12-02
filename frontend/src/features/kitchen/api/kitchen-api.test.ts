import { beforeEach, describe, expect, it, vi } from "vitest";

const client = vi.hoisted(() => ({ apiRequest: vi.fn() }));
const auth = vi.hoisted(() => ({ withStaffSession: vi.fn((action: () => Promise<unknown>) => action()) }));
vi.mock("@/shared/lib/api", () => client);
vi.mock("@/features/auth", () => auth);

import * as api from "./kitchen-api";

const KEY = "0f8fad5b-d9cb-469f-a165-70867728950e";
const ORDER = "11111111-1111-4111-8111-111111111111";
const PRODUCT = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  client.apiRequest.mockReset().mockResolvedValue({});
  auth.withStaffSession.mockClear();
});

/** The requests are checked against the Kitchen service's controllers (kitchen-service api/controller). */
describe("kitchen api contract", () => {
  it("reads one page of a queue with the status, the page and the page size", async () => {
    await api.listOrders("ACTIVE", 2);
    expect(client.apiRequest).toHaveBeenCalledWith("/api/v1/kitchen/orders?status=ACTIVE&page=2&size=20");
  });

  it("reads an order and both cancellation histories by its Order service id", async () => {
    await api.readOrder(ORDER);
    await api.listCancellationRequests(ORDER);
    await api.listOrderCancellations(ORDER);
    expect(client.apiRequest.mock.calls.map(([path]) => path)).toEqual([
      `/api/v1/kitchen/orders/${ORDER}`,
      `/api/v1/kitchen/orders/${ORDER}/cancellation-requests`,
      `/api/v1/kitchen/orders/${ORDER}/order-cancellations`,
    ]);
  });

  it("starts and finishes preparation with PATCH, no body and the command's Idempotency-Key", async () => {
    await api.startPreparation(ORDER, KEY);
    await api.markReady(ORDER, KEY);
    expect(client.apiRequest).toHaveBeenNthCalledWith(1, `/api/v1/kitchen/orders/${ORDER}/start-preparation`, {
      method: "PATCH",
      headers: { "Idempotency-Key": KEY },
    });
    expect(client.apiRequest).toHaveBeenNthCalledWith(2, `/api/v1/kitchen/orders/${ORDER}/mark-ready`, {
      method: "PATCH",
      headers: { "Idempotency-Key": KEY },
    });
  });

  it("asks for a cancellation and answers the Order service with POST and a key", async () => {
    await api.requestCancellation(ORDER, { reasonCode: "OTHER", reasonText: "Masa kalktı" }, KEY);
    await api.answerOrderCancellation(ORDER, "c-1", "REJECTED", KEY);
    expect(client.apiRequest).toHaveBeenNthCalledWith(1, `/api/v1/kitchen/orders/${ORDER}/cancellation-requests`, {
      method: "POST",
      body: { reasonCode: "OTHER", reasonText: "Masa kalktı" },
      headers: { "Idempotency-Key": KEY },
    });
    expect(client.apiRequest).toHaveBeenNthCalledWith(2, `/api/v1/kitchen/orders/${ORDER}/order-cancellations/c-1/answer`, {
      method: "POST",
      body: { decision: "REJECTED" },
      headers: { "Idempotency-Key": KEY },
    });
  });

  it("reads the closed products and a product's availability, and changes it against a version", async () => {
    await api.listClosedProducts(0);
    await api.listClosedProducts(1, "OUT_OF_STOCK");
    await api.readAvailability(PRODUCT);
    await api.changeAvailability(PRODUCT, { status: "AVAILABLE", expectedVersion: 4 }, KEY);
    expect(client.apiRequest.mock.calls.map(([path]) => path)).toEqual([
      "/api/v1/kitchen/products/closed?page=0&size=20",
      "/api/v1/kitchen/products/closed?page=1&size=20&status=OUT_OF_STOCK",
      `/api/v1/kitchen/products/${PRODUCT}/availability`,
      `/api/v1/kitchen/products/${PRODUCT}/availability`,
    ]);
    expect(client.apiRequest.mock.calls[3][1]).toEqual({
      method: "PATCH",
      body: { status: "AVAILABLE", expectedVersion: 4 },
      headers: { "Idempotency-Key": KEY },
    });
  });

  it("reads pending confirmations and the Menu-backed catalogue with encoded filters", async () => {
    await api.listPendingCancellations(2, "PARTIAL");
    await api.listCatalog(1, "OUT_OF_STOCK", "Izgara Köfte");
    expect(client.apiRequest.mock.calls.map(([path]) => path)).toEqual([
      "/api/v1/kitchen/order-cancellations/pending?page=2&size=20&scope=PARTIAL",
      "/api/v1/kitchen/products?page=1&size=20&status=OUT_OF_STOCK&name=Izgara+K%C3%B6fte",
    ]);
  });

  it("reads waste and daily report and records waste with a stable command key", async () => {
    await api.listWaste(1, PRODUCT, "2026-12-01T00:00:00Z", "2026-12-02T00:00:00Z");
    await api.recordWaste(PRODUCT, 3, "SPOILAGE", "  bozuldu  ", KEY);
    await api.readDailyReport("2026-12-02", "Europe/Istanbul");
    expect(client.apiRequest.mock.calls[0][0]).toContain(`productId=${PRODUCT}`);
    expect(client.apiRequest.mock.calls[1]).toEqual(["/api/v1/kitchen/waste", {
      method: "POST", body: { productId: PRODUCT, quantity: 3, reasonCode: "SPOILAGE", description: "bozuldu" },
      headers: { "Idempotency-Key": KEY },
    }]);
    expect(client.apiRequest.mock.calls[2][0]).toBe("/api/v1/kitchen/reports/daily?date=2026-12-02&timeZone=Europe%2FIstanbul");
    expect(auth.withStaffSession).toHaveBeenCalledTimes(3);
  });

  it("runs every request through the staff session renewal and encodes path ids", async () => {
    await api.readOrder("a/b");
    expect(client.apiRequest).toHaveBeenCalledWith("/api/v1/kitchen/orders/a%2Fb");
    expect(auth.withStaffSession).toHaveBeenCalledTimes(1);
  });

  it("never calls the internal Order event endpoint", () => {
    expect(Object.values(api).some((value) => String(value).includes("internal"))).toBe(false);
  });
});
