import { ApiError } from "@/shared/lib/api";
import type { PriceChangedDetails } from "./types";

/**
 * What went wrong, in the customer's terms. Each kind has its own message (order.problems.*): a changed price, a
 * sold-out product, an ended table session and a rate limit need different words and different next steps.
 */
export type ProblemKind =
  | "offline"
  | "sessionEnded"
  | "sessionClosed"
  | "productUnavailable"
  | "cartChanged"
  | "cartAlreadyOrdered"
  | "cartEmpty"
  | "priceChanged"
  | "limitExceeded"
  | "cannotCancel"
  | "cancelPending"
  | "alreadyCancelled"
  | "notFound"
  | "invalidInput"
  | "conflict"
  | "rateLimited"
  | "unavailable"
  | "unknown";

const BY_CODE: Record<string, ProblemKind> = {
  TABLE_SESSION_NOT_ACTIVE: "sessionClosed",
  TABLE_SESSION_CLOSING: "sessionClosed",
  CLOSURE_IN_PROGRESS: "sessionClosed",
  PRODUCT_UNAVAILABLE: "productUnavailable",
  PRODUCT_NOT_FOUND: "productUnavailable",
  TAX_DATA_MISSING: "productUnavailable",
  CART_VERSION_CONFLICT: "cartChanged",
  CART_ALREADY_CHECKED_OUT: "cartAlreadyOrdered",
  CART_EMPTY: "cartEmpty",
  PRICE_CHANGED: "priceChanged",
  QUANTITY_LIMIT_EXCEEDED: "limitExceeded",
  CART_ITEM_LIMIT_EXCEEDED: "limitExceeded",
  CANCELLATION_NOT_ALLOWED: "cannotCancel",
  CANCELLATION_ALREADY_PENDING: "cancelPending",
  ORDER_ALREADY_CANCELLED: "alreadyCancelled",
  ORDER_NOT_FOUND: "notFound",
  CART_ITEM_NOT_FOUND: "notFound",
  IDEMPOTENCY_CONFLICT: "conflict",
  RATE_LIMIT_EXCEEDED: "rateLimited",
  DEPENDENCY_UNAVAILABLE: "unavailable",
};

export function problemKind(error: unknown): ProblemKind {
  if (!(error instanceof ApiError)) return "unknown";
  if (error.status === 0) return "offline";
  const byCode = error.code ? BY_CODE[error.code] : undefined;
  if (byCode) return byCode;
  switch (error.status) {
    case 401:
      return "sessionEnded";
    case 404:
      return "notFound";
    case 409:
      return "conflict";
    case 429:
      return "rateLimited";
    case 400:
    case 422:
      return "invalidInput";
    case 500:
      // The Order service always names its own failures (INTERNAL_ERROR); a bare 500 is the frontend's proxy that
      // could not reach the Gateway.
      return error.code ? "unknown" : "unavailable";
    case 502:
    case 503:
    case 504:
      return "unavailable";
    default:
      return "unknown";
  }
}

/** The guest session is gone or unusable: nothing in the cart or orders can be shown or changed until a new QR scan. */
export function isSessionEnded(error: unknown): boolean {
  return problemKind(error) === "sessionEnded";
}

/**
 * The request may or may not have been carried out: no answer at all, a gateway timeout or an internal error. A
 * definite answer from the Order service (a 4xx, or its own 503 DEPENDENCY_UNAVAILABLE, which writes nothing) is not
 * unknown. A changing request with an unknown outcome is never treated as failed and never repeated with a new key.
 */
export function outcomeUnknown(error: unknown): boolean {
  if (!(error instanceof ApiError)) return true;
  if (error.status === 0) return true;
  return error.status >= 500 && error.code !== "DEPENDENCY_UNAVAILABLE";
}

/** The details of a 409 PRICE_CHANGED answer, or null when the error is something else (or its details are unusable). */
export function priceChangedDetails(error: unknown): PriceChangedDetails | null {
  if (!(error instanceof ApiError) || error.code !== "PRICE_CHANGED" || !error.details) return null;
  const { currentTotalMinor, currentCartVersion, currentPriceFingerprint, priceChanges, cart } = error.details;
  if (
    typeof currentTotalMinor !== "number" ||
    typeof currentCartVersion !== "number" ||
    typeof currentPriceFingerprint !== "string" ||
    !Array.isArray(priceChanges) ||
    typeof cart !== "object" ||
    cart === null
  ) {
    return null;
  }
  return {
    currentTotalMinor,
    currentCartVersion,
    currentPriceFingerprint,
    acknowledgementRequired: error.details.acknowledgementRequired === true,
    priceChanges: priceChanges as PriceChangedDetails["priceChanges"],
    cart: cart as PriceChangedDetails["cart"],
  };
}
