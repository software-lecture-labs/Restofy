/**
 * Public entry point of the order feature. Other code imports from here, never from the inner folders.
 *
 * The menu needs one thing from this feature: `AddToCartButton`, which puts a product (by id) in the guest's cart.
 * `CartLink` shows the cart with its item count wherever a screen wants it.
 */
export { AddToCartButton } from "./components/add-to-cart-button";
export { CustomerOrderLinks } from "./components/customer-order-links";
export { CustomerRouteScope } from "./components/customer-route-scope";
export { CartScreen } from "./components/cart-screen";
export { CustomerShell } from "./components/customer-shell";
export { OrderDetailScreen } from "./components/order-detail-screen";
export { OrdersScreen } from "./components/orders-screen";
export { MAX_ITEM_QUANTITY, MAX_TEXT_LENGTH } from "./config/limits";
export type { CartCustomization } from "./model/types";
