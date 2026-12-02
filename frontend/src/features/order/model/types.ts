/**
 * The Order service's guest-facing JSON, as the frontend reads it. Amounts are integer minor units (kuruş) and are
 * only formatted for display; no price, tax or total is ever calculated here or sent to the server as a fact, the
 * server prices every cart and order itself.
 */

export type RemovedIngredient = { ingredientId: string; name: string };

export type ExtraIngredient = {
  ingredientId: string;
  name: string;
  quantity: number;
  unitPriceMinor?: number;
};

export type CartItem = {
  cartItemId: string;
  productId: string;
  name: string;
  quantity: number;
  removedIngredients: RemovedIngredient[];
  extras: ExtraIngredient[];
  note: string | null;
  /** false: the product cannot be ordered right now (sold out, closed or no longer on the menu). */
  available: boolean;
  /** true: a price component differs from what the cart last validated; the customer must review it at checkout. */
  priceChanged: boolean;
  unitGrossMinor: number | null;
  lineGrossMinor: number | null;
  taxRateBps: number | null;
};

export type Cart = {
  /** null while nothing was ever added. */
  cartId: string | null;
  version: number;
  currency: string | null;
  sessionActive: boolean;
  items: CartItem[];
  totals: { grossMinor: number; netMinor: number | null; vatMinor: number | null };
  /** The total is an estimate; the binding amounts are fixed by the server at checkout. */
  estimate: boolean;
  priceFingerprint: string | null;
};

/** What the customer chooses when adding a product. Ids come from the menu, never prices or names. */
export type CartCustomization = {
  removedIngredientIds?: string[];
  extras?: { ingredientId: string; quantity: number }[];
  note?: string;
};

export type AddCartItemInput = CartCustomization & {
  productId: string;
  quantity: number;
  expectedCartVersion?: number;
};

export const FULFILLMENT_STATUSES = ["RECEIVED", "PREPARING", "READY", "SERVED", "COMPLETED", "CANCELLED"] as const;
export type FulfillmentStatus = (typeof FULFILLMENT_STATUSES)[number];

export const PAYMENT_STATUSES = ["NOT_REQUESTED", "PENDING", "PAID", "FAILED", "CANCELLED"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export type OrderItem = {
  orderItemId: string;
  productId: string;
  name: string;
  quantity: number;
  cancelledQuantity: number;
  remainingQuantity: number;
  removedIngredients: RemovedIngredient[];
  extras: ExtraIngredient[];
  note: string | null;
  unitGrossMinor?: number;
  lineGrossMinor?: number;
};

export type OrderAmounts = { netMinor: number; vatMinor: number; grossMinor: number };

/** The answer to a successful checkout. */
export type PlacedOrder = {
  orderId: string;
  orderNo: string;
  tableSessionId: string;
  fulfillmentStatus: FulfillmentStatus;
  paymentStatus: PaymentStatus;
  currency: string;
  amounts: OrderAmounts;
  items: OrderItem[];
  note: string | null;
  placedAt: string;
};

export type OrderSummary = {
  orderId: string;
  orderNo: string;
  fulfillmentStatus: FulfillmentStatus;
  paymentStatus?: PaymentStatus;
  currency?: string;
  grossMinor?: number;
  currentDueMinor?: number;
  /** Units still active (cancelled units are not counted). */
  unitCount: number;
  placedAt: string;
  version: number;
};

export type OrderView = "active" | "completed" | "cancelled";

export type OrderPage = {
  items: OrderSummary[];
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
  view: string;
};

export type OrderDetail = {
  orderId: string;
  orderNo: string;
  fulfillmentStatus: FulfillmentStatus;
  paymentStatus?: PaymentStatus;
  currency?: string;
  amounts?: OrderAmounts;
  /** What is still owed; 0 once a verified payment settled the order. */
  currentDueMinor?: number;
  cancelledGrossMinor?: number;
  activeGrossMinor?: number;
  items: OrderItem[];
  note: string | null;
  placedAt: string;
  updatedAt: string;
  version: number;
  servedAt?: string;
};

export type OrderHistoryEntry = {
  axis: "FULFILLMENT" | "PAYMENT" | string;
  fromStatus: string | null;
  toStatus: string;
  actorType: string;
  actorRole: string | null;
  source: string | null;
  reason: string | null;
  occurredAt: string;
};

export type OrderHistory = { orderId: string; entries: OrderHistoryEntry[] };

export const CANCELLATION_REASON_CODES = [
  "CHANGED_MIND",
  "ORDERED_BY_MISTAKE",
  "WAIT_TOO_LONG",
  "CUSTOMER_REQUEST",
  "OTHER",
] as const;
export type CancellationReasonCode = (typeof CANCELLATION_REASON_CODES)[number];

export type CancelOrderInput =
  | { cancelAll: true; reasonCodes?: CancellationReasonCode[]; reasonText?: string }
  | {
      items: { orderItemId: string; quantity: number }[];
      reasonCodes?: CancellationReasonCode[];
      reasonText?: string;
    };

export type CancellationStatus = "REQUESTED" | "APPLIED" | "REJECTED";

export type Cancellation = {
  cancellationId: string;
  orderId: string;
  scope: "FULL" | "PARTIAL";
  status: CancellationStatus;
  /** true: the order is being prepared, so only the kitchen can confirm; the order does not change meanwhile. */
  kitchenConfirmationRequired: boolean;
  reasonPending: boolean;
  requestedAt: string;
  decidedAt: string | null;
};

export type Cancellations = { orderId: string; cancellations: Cancellation[] };

/** One changed price component named by a 409 PRICE_CHANGED answer. */
export type PriceChange = {
  cartItemId: string;
  productId: string;
  component: "PRODUCT_PRICE" | "EXTRA_PRICE" | "TAX_RATE" | "PRICE_VERSION" | string;
  name: string | null;
  previous: number | null;
  current: number | null;
};

/** The details of a 409 PRICE_CHANGED answer: what the customer has to see and accept before ordering again. */
export type PriceChangedDetails = {
  currentTotalMinor: number;
  currentCartVersion: number;
  currentPriceFingerprint: string;
  acknowledgementRequired: boolean;
  priceChanges: PriceChange[];
  cart: Cart;
};
