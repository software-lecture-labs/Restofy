import { beforeEach, describe, expect, it, vi } from "vitest";

const guestRequest = vi.hoisted(() => vi.fn());
vi.mock("@/shared/lib/api", () => ({ guestRequest }));

import * as api from "./order-api";

beforeEach(() => {
  guestRequest.mockReset();
  guestRequest.mockResolvedValue({});
});

describe("order api", () => {
  it("reads the cart of the current guest", async () => {
    await api.getCart();
    expect(guestRequest).toHaveBeenCalledWith("/api/v1/carts/current");
  });

  it("adds a product with ids and a quantity only, under the caller's idempotency key", async () => {
    const input = { productId: "p-1", quantity: 2, note: "az tuzlu", expectedCartVersion: 3 };
    await api.addCartItem(input, "key-12345678");
    expect(guestRequest).toHaveBeenCalledWith("/api/v1/carts/current/items", {
      method: "POST",
      body: input,
      idempotencyKey: "key-12345678",
    });
  });

  it("sets a quantity with the cart version the customer is looking at", async () => {
    await api.setCartItemQuantity("line-1", 4, 7);
    expect(guestRequest).toHaveBeenCalledWith("/api/v1/carts/current/items/line-1", {
      method: "PATCH",
      body: { quantity: 4, expectedCartVersion: 7 },
    });
  });

  it("removes a line and clears the cart with the expected version in the query", async () => {
    await api.removeCartItem("line-1", 7);
    expect(guestRequest).toHaveBeenLastCalledWith("/api/v1/carts/current/items/line-1?expectedCartVersion=7", {
      method: "DELETE",
    });
    await api.clearCart(8);
    expect(guestRequest).toHaveBeenLastCalledWith("/api/v1/carts/current/items?expectedCartVersion=8", {
      method: "DELETE",
    });
  });

  it("places an order from what the customer confirmed, under an idempotency key", async () => {
    const input = { expectedCartVersion: 3, expectedTotalMinor: 2600, expectedPriceFingerprint: "a".repeat(64) };
    await api.checkout(input, "key-87654321");
    expect(guestRequest).toHaveBeenCalledWith("/api/v1/orders", {
      method: "POST",
      body: input,
      idempotencyKey: "key-87654321",
    });
  });

  it("lists one view of the guest's own orders", async () => {
    await api.listOrders("completed", 1, 10);
    expect(guestRequest).toHaveBeenCalledWith("/api/v1/orders?view=completed&page=1&limit=10");
    await api.listOrders("active");
    expect(guestRequest).toHaveBeenLastCalledWith("/api/v1/orders?view=active&page=0&limit=20");
  });

  it("reads one order, its history and its cancellations", async () => {
    await api.getOrder("o-1");
    expect(guestRequest).toHaveBeenLastCalledWith("/api/v1/orders/o-1");
    await api.getOrderHistory("o-1");
    expect(guestRequest).toHaveBeenLastCalledWith("/api/v1/orders/o-1/history");
    await api.getCancellations("o-1");
    expect(guestRequest).toHaveBeenLastCalledWith("/api/v1/orders/o-1/cancellations");
  });

  it("cancels under an idempotency key", async () => {
    await api.cancelOrder("o-1", { cancelAll: true, reasonCodes: ["CHANGED_MIND"] }, "key-cancel-1");
    expect(guestRequest).toHaveBeenCalledWith("/api/v1/orders/o-1/cancellations", {
      method: "POST",
      body: { cancelAll: true, reasonCodes: ["CHANGED_MIND"] },
      idempotencyKey: "key-cancel-1",
    });
  });
});
