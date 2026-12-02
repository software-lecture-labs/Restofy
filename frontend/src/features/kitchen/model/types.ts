/**
 * The Kitchen service's staff API as it answers (kitchen-service api/dto). Times are ISO instants. The kitchen carries
 * no prices; table and order numbers are the snapshot the Order service sent when the order was accepted.
 */

export type KitchenOrderStatus = "WAITING" | "PREPARING" | "READY" | "CANCELLED";

/** `ACTIVE` is WAITING and PREPARING together; the queue is always oldest first. */
export type KitchenStatusFilter = "ACTIVE" | KitchenOrderStatus;

export interface KitchenOrderSummary {
  orderId: string;
  orderNumber: string;
  tableNumber: string;
  tableSessionId: string;
  status: KitchenOrderStatus;
  receivedAt: string;
  /** Preparation has not started yet; a hint only, it never changes the order of the queue. */
  newArrival: boolean;
  itemCount: number;
  cancelledAt: string | null;
  cancellationReason: string | null;
}

export interface KitchenOrderOption {
  action: "ADD" | "REMOVE";
  optionId: string;
  name: string;
  quantity: number;
  note: string | null;
}

export interface KitchenOrderItem {
  orderItemId: string;
  productId: string;
  productName: string;
  quantity: number;
  note: string | null;
  options: KitchenOrderOption[];
}

export interface KitchenOrderDetail {
  orderId: string;
  orderNumber: string;
  tableNumber: string;
  tableSessionId: string;
  status: KitchenOrderStatus;
  receivedAt: string;
  startedAt: string | null;
  readyAt: string | null;
  /** Set only once the Order service approved a cancellation; a pending request changes neither field. */
  cancelledAt: string | null;
  cancellationReason: string | null;
  items: KitchenOrderItem[];
}

export interface Page<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export type CancellationReason = "OUT_OF_STOCK" | "CUSTOMER_REQUEST" | "KITCHEN_ERROR" | "OTHER";

/** A kitchen request to cancel the whole order. REQUESTED means the Order service has not decided: nothing is cancelled. */
export interface CancellationRequest {
  requestId: string;
  orderId: string;
  status: "REQUESTED" | "APPROVED" | "REJECTED";
  reasonCode: CancellationReason;
  reasonText: string | null;
  productId: string | null;
  orderItemId: string | null;
  requestedAt: string;
  requestedByUserId: string;
  decidedAt: string | null;
  decisionReasonCode: string | null;
}

export interface CancellationRequestInput {
  reasonCode: CancellationReason;
  reasonText?: string;
  /** The stock reference of an OUT_OF_STOCK request: a line of this order. */
  productId?: string;
  orderItemId?: string;
}

/**
 * The Order service asking the kitchen to confirm a cancellation. `status` is the kitchen's answer, `orderOutcome`
 * separately what the Order service did; APPROVED with REJECTED is a valid pair (the kitchen agreed, Order did not).
 */
export interface OrderCancellation {
  cancellationId: string;
  orderId: string;
  scope: "FULL" | "PARTIAL";
  items: { orderItemId: string; quantity: number }[];
  requestedAt: string;
  status: "AWAITING_KITCHEN" | "APPROVED" | "REJECTED";
  answeredAt: string | null;
  answeredByUserId: string | null;
  rejectionCode: string | null;
  orderOutcome: "APPLIED" | "REJECTED" | "SUPERSEDED" | null;
  orderDecidedAt: string | null;
  orderRejectionCode: string | null;
}

export type CancellationAnswer = "APPROVED" | "REJECTED";

export interface PendingOrderCancellation {
  cancellationId: string;
  orderId: string;
  orderNumber: string;
  tableNumber: string;
  scope: "FULL" | "PARTIAL";
  items: { orderItemId: string; quantity: number }[];
  requestedAt: string;
  status: "AWAITING_KITCHEN";
}

export type AvailabilityStatus = "AVAILABLE" | "OUT_OF_STOCK" | "TEMPORARILY_CLOSED";
export type ClosedStatus = Exclude<AvailabilityStatus, "AVAILABLE">;

/** A product's availability as the Menu service answers it now; `version` is what the next change must carry. */
export interface ProductAvailability {
  productId: string;
  status: AvailabilityStatus;
  version: number;
}

export interface ClosedProduct {
  productId: string;
  productName: string | null;
  status: ClosedStatus;
  reasonCode: string | null;
  reasonText: string | null;
  changedAt: string | null;
  changedByUserId: string | null;
  version: number;
  published: boolean | null;
  active: boolean | null;
}

export interface CatalogProduct {
  productId: string;
  productName: string;
  status: AvailabilityStatus;
  reasonCode: string | null;
  reasonText: string | null;
  changedAt: string;
  version: number;
  published: boolean;
}

export type WasteReason = "WRONG_PREPARATION" | "SPOILAGE" | "DAMAGE" | "CANCELLATION_WASTE" | "OTHER";

export interface WasteRecord {
  id: string;
  productId: string;
  productName: string | null;
  quantity: number;
  reasonCode: WasteReason;
  description: string | null;
  orderId: string | null;
  recordedAt: string;
  recordedByUserId: string;
}

export interface DailyKitchenReport {
  date: string;
  timeZone: string;
  windowStart: string;
  windowEnd: string;
  dayComplete: boolean;
  orders: {
    received: number;
    currentStatusOfReceived: { waiting: number; preparing: number; ready: number; cancelled: number };
    duringDay: { becameReady: number; cancelled: number };
  };
  waste: {
    totalQuantity: number;
    recordCount: number;
    byReason: { reasonCode: WasteReason; quantity: number; records: number }[];
  };
}

export interface AvailabilityChange {
  status: AvailabilityStatus;
  /** Required to close a product, optional to reopen it. */
  reasonCode?: string;
  reasonText?: string;
  /** The availability version the decision was made on. */
  expectedVersion: number;
}

/** Menu's receipt for one change; a replayed receipt describes that earlier execution, not necessarily the product now. */
export interface AvailabilityReceipt {
  productId: string;
  status: AvailabilityStatus;
  outcome: "APPLIED" | "NO_CHANGE";
  replayed: boolean;
  version: number;
}

export const closedStatuses: readonly ClosedStatus[] = ["OUT_OF_STOCK", "TEMPORARILY_CLOSED"];

export const cancellationReasons: readonly CancellationReason[] = [
  "OUT_OF_STOCK",
  "CUSTOMER_REQUEST",
  "KITCHEN_ERROR",
  "OTHER",
];

/** Limits the Kitchen service checks; the form only helps the person stay within them. */
export const limits = {
  /** An OTHER cancellation needs an explanation; the Order service, and so the guest, can read it. */
  otherReasonText: 300,
  noteText: 500,
  closingText: 500,
} as const;
