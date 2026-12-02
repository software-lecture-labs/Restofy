import { withStaffSession } from "@/features/auth";
import { apiRequest } from "@/shared/lib/api";
import type {
  AvailabilityChange,
  AvailabilityReceipt,
  CancellationAnswer,
  CancellationRequest,
  CancellationRequestInput,
  ClosedProduct,
  ClosedStatus,
  CatalogProduct,
  DailyKitchenReport,
  KitchenOrderDetail,
  KitchenOrderSummary,
  KitchenStatusFilter,
  OrderCancellation,
  PendingOrderCancellation,
  Page,
  ProductAvailability,
  WasteReason,
  WasteRecord,
} from "../model/types";

/**
 * The Kitchen service's staff API through the Gateway. The restaurant and the person come from the verified session on
 * the server, never from here. Every changing call carries the Idempotency-Key of its command (see CommandKeys).
 */
const orders = "/api/v1/kitchen/orders";
const products = "/api/v1/kitchen/products";

const orderPath = (orderId: string) => `${orders}/${encodeURIComponent(orderId)}`;
const productPath = (productId: string) => `${products}/${encodeURIComponent(productId)}`;

export const PAGE_SIZE = 20;

/** One page of the queue for a status, oldest first. */
export function listOrders(status: KitchenStatusFilter, page: number): Promise<Page<KitchenOrderSummary>> {
  const query = new URLSearchParams({ status, page: String(page), size: String(PAGE_SIZE) });
  return withStaffSession(() => apiRequest<Page<KitchenOrderSummary>>(`${orders}?${query}`));
}

export function readOrder(orderId: string): Promise<KitchenOrderDetail> {
  return withStaffSession(() => apiRequest<KitchenOrderDetail>(orderPath(orderId)));
}

/** WAITING to PREPARING. A repeat of the same command (same key) comes back unchanged. */
export function startPreparation(orderId: string, key: string): Promise<KitchenOrderDetail> {
  const path = `${orderPath(orderId)}/start-preparation`;
  return withStaffSession(() => apiRequest<KitchenOrderDetail>(path, { method: "PATCH", headers: { "Idempotency-Key": key } }));
}

/** PREPARING to READY. A WAITING order cannot be marked ready. */
export function markReady(orderId: string, key: string): Promise<KitchenOrderDetail> {
  const path = `${orderPath(orderId)}/mark-ready`;
  return withStaffSession(() => apiRequest<KitchenOrderDetail>(path, { method: "PATCH", headers: { "Idempotency-Key": key } }));
}

/** The kitchen's own requests to cancel the order, newest first. */
export function listCancellationRequests(orderId: string): Promise<CancellationRequest[]> {
  return withStaffSession(() => apiRequest<CancellationRequest[]>(`${orderPath(orderId)}/cancellation-requests`));
}

/** Asks the Order service to cancel the whole order; the order stays as it is until Order decides. */
export function requestCancellation(
  orderId: string,
  input: CancellationRequestInput,
  key: string,
): Promise<CancellationRequest> {
  const path = `${orderPath(orderId)}/cancellation-requests`;
  return withStaffSession(() =>
    apiRequest<CancellationRequest>(path, { method: "POST", body: input, headers: { "Idempotency-Key": key } }),
  );
}

/** The Order service's requests for the kitchen's confirmation of a cancellation, newest first. */
export function listOrderCancellations(orderId: string): Promise<OrderCancellation[]> {
  return withStaffSession(() => apiRequest<OrderCancellation[]>(`${orderPath(orderId)}/order-cancellations`));
}

export function listPendingCancellations(page: number, scope?: "FULL" | "PARTIAL"): Promise<Page<PendingOrderCancellation>> {
  const query = new URLSearchParams({ page: String(page), size: String(PAGE_SIZE) });
  if (scope) query.set("scope", scope);
  return withStaffSession(() => apiRequest<Page<PendingOrderCancellation>>(`/api/v1/kitchen/order-cancellations/pending?${query}`));
}

export function listCatalog(page: number, status?: CatalogProduct["status"], name?: string): Promise<Page<CatalogProduct>> {
  const query = new URLSearchParams({ page: String(page), size: String(PAGE_SIZE) });
  if (status) query.set("status", status);
  if (name) query.set("name", name);
  return withStaffSession(() => apiRequest<Page<CatalogProduct>>(`${products}?${query}`));
}

export function listWaste(page: number, productId?: string, recordedFrom?: string, recordedTo?: string): Promise<Page<WasteRecord>> {
  const query = new URLSearchParams({ page: String(page), size: String(PAGE_SIZE) });
  if (productId) query.set("productId", productId);
  if (recordedFrom) query.set("recordedFrom", recordedFrom);
  if (recordedTo) query.set("recordedTo", recordedTo);
  return withStaffSession(() => apiRequest<Page<WasteRecord>>(`/api/v1/kitchen/waste?${query}`));
}

export function recordWaste(productId: string, quantity: number, reasonCode: WasteReason, description: string, key: string): Promise<WasteRecord> {
  return withStaffSession(() => apiRequest<WasteRecord>("/api/v1/kitchen/waste", {
    method: "POST", body: { productId, quantity, reasonCode, description: description.trim() || null }, headers: { "Idempotency-Key": key },
  }));
}

export function readDailyReport(date: string, timeZone: string): Promise<DailyKitchenReport> {
  const query = new URLSearchParams({ date, timeZone });
  return withStaffSession(() => apiRequest<DailyKitchenReport>(`/api/v1/kitchen/reports/daily?${query}`));
}

export function answerOrderCancellation(
  orderId: string,
  cancellationId: string,
  decision: CancellationAnswer,
  key: string,
): Promise<OrderCancellation> {
  const path = `${orderPath(orderId)}/order-cancellations/${encodeURIComponent(cancellationId)}/answer`;
  return withStaffSession(() =>
    apiRequest<OrderCancellation>(path, { method: "POST", body: { decision }, headers: { "Idempotency-Key": key } }),
  );
}

/** One page of the closed products as the Menu service reports them, newest closing first. */
export function listClosedProducts(page: number, status?: ClosedStatus): Promise<Page<ClosedProduct>> {
  const query = new URLSearchParams({ page: String(page), size: String(PAGE_SIZE) });
  if (status) query.set("status", status);
  return withStaffSession(() => apiRequest<Page<ClosedProduct>>(`${products}/closed?${query}`));
}

/** The product's availability and version as the Menu service answers it now. */
export function readAvailability(productId: string): Promise<ProductAvailability> {
  return withStaffSession(() => apiRequest<ProductAvailability>(`${productPath(productId)}/availability`));
}

/** Closes or reopens a product; only Menu's receipt is a success. */
export function changeAvailability(
  productId: string,
  change: AvailabilityChange,
  key: string,
): Promise<AvailabilityReceipt> {
  const path = `${productPath(productId)}/availability`;
  return withStaffSession(() =>
    apiRequest<AvailabilityReceipt>(path, { method: "PATCH", body: change, headers: { "Idempotency-Key": key } }),
  );
}
