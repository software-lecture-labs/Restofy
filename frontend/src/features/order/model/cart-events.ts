/**
 * The cart badge in the header and the add-to-cart buttons live in different parts of the page. When the cart
 * changes, whoever changed it announces the new item count on the window, and the badge listens.
 */
const EVENT = "restofy:cart-count";

export function announceCartCount(count: number): void {
  window.dispatchEvent(new CustomEvent<number>(EVENT, { detail: count }));
}

export function onCartCount(listener: (count: number) => void): () => void {
  const handler = (event: Event) => listener((event as CustomEvent<number>).detail);
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}

/** The number of units in the cart (what the badge shows). */
export function unitCount(cart: { items: { quantity: number }[] }): number {
  return cart.items.reduce((sum, item) => sum + item.quantity, 0);
}
