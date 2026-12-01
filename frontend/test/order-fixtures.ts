import type {
  Cart,
  CartItem,
  Cancellation,
  OrderDetail,
  OrderItem,
  OrderSummary,
  PlacedOrder,
} from "@/features/order/model/types";

/** Synthetic Order service answers for the tests; ids and amounts mean nothing. */

export function cartItem(overrides: Partial<CartItem> = {}): CartItem {
  return {
    cartItemId: "line-1",
    productId: "product-1",
    name: "Izgara Köfte",
    quantity: 2,
    removedIngredients: [],
    extras: [],
    note: null,
    available: true,
    priceChanged: false,
    unitGrossMinor: 1300,
    lineGrossMinor: 2600,
    taxRateBps: 1000,
    ...overrides,
  };
}

export function cart(overrides: Partial<Cart> = {}): Cart {
  const items = overrides.items ?? [cartItem()];
  return {
    cartId: "cart-1",
    version: 3,
    currency: "TRY",
    sessionActive: true,
    items,
    totals: { grossMinor: 2600, netMinor: 2364, vatMinor: 236 },
    estimate: true,
    priceFingerprint: "a".repeat(64),
    ...overrides,
  };
}

export function emptyCart(): Cart {
  return cart({
    cartId: null,
    version: 0,
    currency: null,
    items: [],
    totals: { grossMinor: 0, netMinor: null, vatMinor: null },
    priceFingerprint: null,
  });
}

export function orderItem(overrides: Partial<OrderItem> = {}): OrderItem {
  return {
    orderItemId: "oi-1",
    productId: "product-1",
    name: "Izgara Köfte",
    quantity: 2,
    cancelledQuantity: 0,
    remainingQuantity: 2,
    removedIngredients: [],
    extras: [],
    note: null,
    unitGrossMinor: 1300,
    lineGrossMinor: 2600,
    ...overrides,
  };
}

export function placedOrder(overrides: Partial<PlacedOrder> = {}): PlacedOrder {
  return {
    orderId: "11111111-1111-4111-8111-111111111111",
    orderNo: "ORD-000007",
    tableSessionId: "session-1",
    fulfillmentStatus: "RECEIVED",
    paymentStatus: "NOT_REQUESTED",
    currency: "TRY",
    amounts: { netMinor: 2364, vatMinor: 236, grossMinor: 2600 },
    items: [orderItem()],
    note: null,
    placedAt: "2026-12-01T10:00:00Z",
    ...overrides,
  };
}

export function orderSummary(overrides: Partial<OrderSummary> = {}): OrderSummary {
  return {
    orderId: "11111111-1111-4111-8111-111111111111",
    orderNo: "ORD-000007",
    fulfillmentStatus: "PREPARING",
    paymentStatus: "NOT_REQUESTED",
    currency: "TRY",
    grossMinor: 2600,
    currentDueMinor: 2600,
    unitCount: 2,
    placedAt: "2026-12-01T10:00:00Z",
    version: 2,
    ...overrides,
  };
}

export function orderDetail(overrides: Partial<OrderDetail> = {}): OrderDetail {
  return {
    orderId: "11111111-1111-4111-8111-111111111111",
    orderNo: "ORD-000007",
    fulfillmentStatus: "RECEIVED",
    paymentStatus: "NOT_REQUESTED",
    currency: "TRY",
    amounts: { netMinor: 2364, vatMinor: 236, grossMinor: 2600 },
    currentDueMinor: 2600,
    cancelledGrossMinor: 0,
    activeGrossMinor: 2600,
    items: [orderItem()],
    note: null,
    placedAt: "2026-12-01T10:00:00Z",
    updatedAt: "2026-12-01T10:00:00Z",
    version: 1,
    ...overrides,
  };
}

export function cancellation(overrides: Partial<Cancellation> = {}): Cancellation {
  return {
    cancellationId: "can-1",
    orderId: "11111111-1111-4111-8111-111111111111",
    scope: "FULL",
    status: "APPLIED",
    kitchenConfirmationRequired: false,
    reasonPending: false,
    requestedAt: "2026-12-01T10:05:00Z",
    decidedAt: "2026-12-01T10:05:00Z",
    ...overrides,
  };
}
