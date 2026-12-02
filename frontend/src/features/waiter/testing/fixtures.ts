import type { Order, ServiceCall, TableSummary } from "../model/types";

/** Answers of the Waiter API as the tests need them; every field can be overridden. */

export const ids = {
  table: "8f46771d-abe4-4287-a292-fc71d59f3828",
  session: "5b1c0f6e-0000-4000-8000-0000000000a1",
  order: "3c211b57-fc4f-467f-b4bf-0e28f6d3613b",
  call: "a23eb978-82e6-430b-996d-5d207c06370b",
  command: "6e0d6a42-0000-4000-8000-0000000000c1",
};

export function aTable(overrides: Partial<TableSummary> = {}): TableSummary {
  return {
    id: ids.table,
    tableNumber: "12",
    displayName: null,
    capacity: 4,
    active: true,
    operationalStatus: "OCCUPIED",
    session: {
      id: ids.session,
      status: "OPEN",
      openedAt: "2026-12-02T09:00:00Z",
      lastActivityAt: "2026-12-02T09:30:00Z",
      scanCount: 2,
      version: 3,
    },
    activeOrderCount: 1,
    openCallCount: 0,
    billRequested: false,
    version: 7,
    readyForNewCustomer: false,
    pendingCommand: null,
    ...overrides,
  };
}

export function aFreeTable(overrides: Partial<TableSummary> = {}): TableSummary {
  return aTable({
    operationalStatus: "AVAILABLE",
    session: null,
    activeOrderCount: 0,
    readyForNewCustomer: true,
    ...overrides,
  });
}

export function anOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: ids.order,
    orderNumber: "A-1042",
    table: { id: ids.table, tableNumber: "12", displayName: null, operationalStatus: "OCCUPIED" },
    session: { id: ids.session, current: true },
    businessStatus: "ACCEPTED",
    deliveryStatus: "PENDING",
    preparation: {
      status: "READY",
      startedAt: "2026-12-02T09:05:00Z",
      readyAt: "2026-12-02T09:10:00Z",
      asOf: "2026-12-02T09:11:00Z",
    },
    payment: { status: "NOT_PAID", asOf: "2026-12-02T09:11:00Z" },
    acceptedAt: "2026-12-02T09:00:00Z",
    servedAt: null,
    currency: "TRY",
    originalGrossTotal: 150,
    cancelledGrossTotal: 0,
    payableTotal: 150,
    items: [
      {
        id: "item-1",
        productId: "product-1",
        productName: "Izgara Köfte",
        quantity: 2,
        cancelledQuantity: 0,
        remainingQuantity: 2,
        unitGrossPrice: 75,
        lineGrossTotal: 150,
        note: "Az pişmiş",
        options: [{ name: "Soğan", action: "REMOVE", quantity: 1, unitPriceDelta: 0 }],
      },
    ],
    cancellations: [],
    cancellationsKnown: false,
    serveCommand: null,
    version: 4,
    ...overrides,
  };
}

export function aCall(overrides: Partial<ServiceCall> = {}): ServiceCall {
  return {
    id: ids.call,
    tableId: ids.table,
    tableSessionId: ids.session,
    type: "WAITER",
    status: "OPEN",
    message: null,
    createdAt: "2026-12-02T09:20:00Z",
    claimedByUserId: null,
    claimedAt: null,
    resolvedByUserId: null,
    resolvedAt: null,
    version: 0,
    closureReason: null,
    cancelledAt: null,
    notification: null,
    ...overrides,
  };
}

export function aPage<T>(items: readonly T[], overrides: Partial<{ page: number; totalPages: number; totalElements: number }> = {}) {
  return { items, page: 0, size: 20, totalElements: items.length, totalPages: 1, ...overrides };
}
