/**
 * Where the customer screens live. The menu path is the one place the Order screens need to know about the menu:
 * "go back to the menu" links point there, so whoever builds the real menu changes this single value.
 */
export const customerRoutes = {
  /** The page the QR code opens (the token travels in the URL fragment, never in a request). */
  entry: "/table",
  menu: "/table/menu",
  cart: "/table/cart",
  orders: "/table/orders",
  order: (orderId: string) => `/table/orders/${orderId}`,
} as const;
