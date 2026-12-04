import { guestRequest } from "@/shared/lib/api";
import type {
  AddCartItemInput,
  CancelOrderInput,
  Cancellation,
  Cancellations,
  Cart,
  OrderDetail,
  OrderHistory,
  OrderPage,
  OrderView,
  PlacedOrder,
} from "../model/types";

const CARTS = "/api/v1/carts/current";
const ORDERS = "/api/v1/orders";

/** Every call below answers for the guest of the browser's own QR session; there is no way to name another one. */

export function getCart(): Promise<Cart> {
  return guestRequest<Cart>(CARTS);
}

export function addCartItem(input: AddCartItemInput, idempotencyKey: string): Promise<Cart> {
  return guestRequest<Cart>(`${CARTS}/items`, { method: "POST", body: input, idempotencyKey });
}

export function setCartItemQuantity(cartItemId: string, quantity: number, expectedCartVersion: number): Promise<Cart> {
  return guestRequest<Cart>(`${CARTS}/items/${cartItemId}`, {
    method: "PATCH",
    body: { quantity, expectedCartVersion },
  });
}

export function removeCartItem(cartItemId: string, expectedCartVersion: number): Promise<Cart> {
  return guestRequest<Cart>(`${CARTS}/items/${cartItemId}?expectedCartVersion=${expectedCartVersion}`, {
    method: "DELETE",
  });
}

export function clearCart(expectedCartVersion: number): Promise<Cart> {
  return guestRequest<Cart>(`${CARTS}/items?expectedCartVersion=${expectedCartVersion}`, { method: "DELETE" });
}

/** What the customer confirmed at checkout. The server re-prices the cart and accepts the order only if this matches. */
export type CheckoutInput = {
  expectedCartVersion: number;
  expectedTotalMinor: number;
  note?: string;
  expectedPriceFingerprint?: string;
  acknowledgePriceChanges?: boolean;
};

export function checkout(input: CheckoutInput, idempotencyKey: string): Promise<PlacedOrder> {
  return guestRequest<PlacedOrder>(ORDERS, { method: "POST", body: input, idempotencyKey });
}

export function listOrders(view: OrderView, page = 0, limit = 20): Promise<OrderPage> {
  const query = new URLSearchParams({ view, page: String(page), limit: String(limit) });
  return guestRequest<OrderPage>(`${ORDERS}?${query}`);
}

export function getOrder(orderId: string): Promise<OrderDetail> {
  return guestRequest<OrderDetail>(`${ORDERS}/${orderId}`);
}

export function getOrderHistory(orderId: string): Promise<OrderHistory> {
  return guestRequest<OrderHistory>(`${ORDERS}/${orderId}/history`);
}

export function cancelOrder(orderId: string, input: CancelOrderInput, idempotencyKey: string): Promise<Cancellation> {
  return guestRequest<Cancellation>(`${ORDERS}/${orderId}/cancellations`, {
    method: "POST",
    body: input,
    idempotencyKey,
  });
}

export function getCancellations(orderId: string): Promise<Cancellations> {
  return guestRequest<Cancellations>(`${ORDERS}/${orderId}/cancellations`);
}
