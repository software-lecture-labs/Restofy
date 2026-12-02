const orderPaths = {
  cart: "/table/cart",
  orders: "/table/orders",
  order: (orderId: string) => `/table/orders/${encodeURIComponent(orderId)}`,
} as const;

const RESTAURANT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The menu reference is used only for navigation. The guest cookie scopes all API calls. */
export function customerRoutes(restaurantRef?: string | null) {
  const id = restaurantRef && RESTAURANT_ID.test(restaurantRef) ? restaurantRef : null;
  const query = id ? `?menu=${id}` : "";
  return {
    menu: id ? `/menu/${id}` : "/menu",
    cart: orderPaths.cart + query,
    orders: orderPaths.orders + query,
    order: (orderId: string) => orderPaths.order(orderId) + query,
  };
}
