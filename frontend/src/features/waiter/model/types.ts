/**
 * The answers of the Waiter API (`/api/v1/waiters`), field by field as the response records of the Waiter service
 * (`backend/services/waiter-service`) define them. Instants are ISO-8601 strings, money amounts are numbers in `currency`.
 */

export type Page<T> = Readonly<{ items: readonly T[]; page: number; size: number; totalElements: number; totalPages: number }>;

export type TableStatus = "AVAILABLE" | "OCCUPIED" | "CLEANING" | "DISABLED";
export type SessionStatus = "OPEN" | "CLOSING";
export type TableCommandType = "CLOSE" | "CLEAN";
export type TableCommandStatus = "PENDING" | "IN_PROGRESS" | "COMPLETED" | "REJECTED" | "UNKNOWN";

export type TableSession = Readonly<{
  id: string;
  status: SessionStatus;
  openedAt: string | null;
  lastActivityAt: string | null;
  /** QR scans, not people. */
  scanCount: number | null;
  version: number;
}>;

export type PendingCommand = Readonly<{
  commandId: string;
  type: TableCommandType;
  status: TableCommandStatus;
  requestedAt: string;
}>;

export type TableSummary = Readonly<{
  id: string;
  tableNumber: string;
  displayName: string | null;
  capacity: number | null;
  active: boolean;
  operationalStatus: TableStatus;
  session: TableSession | null;
  activeOrderCount: number;
  /** Unresolved WAITER and HELP calls of the live session. */
  openCallCount: number;
  /** An unresolved BILL call of the live session. */
  billRequested: boolean;
  version: number;
  readyForNewCustomer: boolean;
  pendingCommand: PendingCommand | null;
}>;

export type CallType = "WAITER" | "HELP" | "BILL";
export type CallStatus = "OPEN" | "CLAIMED" | "RESOLVED" | "CANCELLED";

/** An open call as the table detail lists it. */
export type ServiceRequest = Readonly<{
  id: string;
  type: CallType;
  status: CallStatus;
  /** Free text of the guest: shown as text, never as markup. */
  message: string | null;
  createdAt: string;
  claimedAt: string | null;
  version: number;
}>;

export type TableDetail = Readonly<{ table: TableSummary; openServiceRequests: readonly ServiceRequest[] }>;

export type NotificationSync = Readonly<{
  eventId: string;
  callVersion: number;
  status: "PENDING" | "DELIVERED" | "SUPERSEDED" | "DEAD";
  attemptCount: number;
  lastErrorCode: string | null;
  lastAttemptAt: string | null;
  deliveredAt: string | null;
}>;

export type ServiceCall = Readonly<{
  id: string;
  tableId: string;
  tableSessionId: string;
  type: CallType;
  status: CallStatus;
  message: string | null;
  createdAt: string;
  claimedByUserId: string | null;
  claimedAt: string | null;
  resolvedByUserId: string | null;
  resolvedAt: string | null;
  version: number;
  closureReason: "TABLE_SESSION_CLOSED" | null;
  cancelledAt: string | null;
  notification: NotificationSync | null;
}>;

export type OrderView = "ACTIVE" | "READY_HISTORY" | "AWAITING_DELIVERY" | "CANCELLED";
export type SessionScope = "CURRENT" | "ALL";
export type BusinessStatus = "ACCEPTED" | "PARTIALLY_CANCELLED" | "CANCELLED" | "COMPLETED";
export type DeliveryStatus = "PENDING" | "SERVED";
export type PreparationStatus = "WAITING" | "PREPARING" | "READY" | "CANCELLED";
export type PaymentStatus = "NOT_PAID" | "PENDING" | "PAID" | "UNKNOWN";
export type ServeCommandStatus = "PENDING" | "CONFIRMED" | "REJECTED" | "UNKNOWN";

export type OrderOption = Readonly<{ name: string; action: "ADD" | "REMOVE"; quantity: number; unitPriceDelta: number }>;

export type OrderItem = Readonly<{
  id: string;
  productId: string;
  productName: string;
  quantity: number;
  cancelledQuantity: number;
  /** Still to be served: quantity minus the cancelled part. */
  remainingQuantity: number;
  unitGrossPrice: number;
  lineGrossTotal: number;
  note: string | null;
  options: readonly OrderOption[];
}>;

export type CancellationSource = "CUSTOMER" | "KITCHEN" | "WAITER" | "ADMIN";

export type Cancellation = Readonly<{
  id: string;
  source: CancellationSource;
  status: "REQUESTED" | "APPROVED" | "REJECTED";
  reasonCodes: readonly string[];
  reasonText: string | null;
  requestedAt: string | null;
  decidedAt: string | null;
  items: readonly Readonly<{ orderItemId: string; quantity: number }>[];
}>;

export type Order = Readonly<{
  id: string;
  orderNumber: string;
  table: Readonly<{ id: string; tableNumber: string; displayName: string | null; operationalStatus: TableStatus }>;
  session: Readonly<{ id: string; current: boolean }>;
  businessStatus: BusinessStatus;
  deliveryStatus: DeliveryStatus;
  /** Kitchen's state as Order last heard it; null until Kitchen's record reached Order. */
  preparation: Readonly<{
    status: PreparationStatus;
    startedAt: string | null;
    readyAt: string | null;
    asOf: string | null;
  }> | null;
  /** Payment's summary as Order last heard it: a display, not a proof of payment. */
  payment: Readonly<{ status: PaymentStatus; asOf: string | null }> | null;
  acceptedAt: string;
  servedAt: string | null;
  currency: string;
  originalGrossTotal: number | null;
  cancelledGrossTotal: number | null;
  payableTotal: number | null;
  items: readonly OrderItem[];
  cancellations: readonly Cancellation[];
  /** False on list rows: their cancellations are only read with the order itself. */
  cancellationsKnown: boolean;
  /** A serve command whose result is not known yet: ask for it before serving again. */
  serveCommand: Readonly<{ commandId: string; status: "PENDING" | "UNKNOWN"; requestedAt: string }> | null;
  version: number | null;
}>;

export type ServeCommand = Readonly<{
  commandId: string;
  orderId: string;
  tableSessionId: string;
  expectedVersion: number;
  status: ServeCommandStatus;
  rejectionCode: string | null;
  requestedAt: string;
  completedAt: string | null;
  reconciliation: string | null;
  order: Readonly<{
    id: string;
    orderNumber: string;
    deliveryStatus: DeliveryStatus;
    servedAt: string | null;
    version: number | null;
  }> | null;
}>;

export type TableCommand = Readonly<{
  commandId: string;
  type: TableCommandType;
  tableId: string;
  tableSessionId: string | null;
  expectedVersion: number;
  status: TableCommandStatus;
  rejectionCode: string | null;
  blockers: readonly string[];
  requestedAt: string;
  completedAt: string | null;
  reconciliation: string | null;
  closure: Readonly<{
    closedAt: string;
    endedGuestSessions: number;
    cancelledCalls: number;
    reconciliationRequired: boolean;
  }> | null;
  cleaning: Readonly<{ tableVersion: number; readyForNewCustomer: boolean }> | null;
}>;
