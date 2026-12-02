import { describe, expect, it } from "vitest";
import { ApiError } from "@/shared/lib/api";
import { isSessionEnded, outcomeUnknown, priceChangedDetails, problemKind } from "./problem";

const cart = { cartId: "c", version: 4, currency: "TRY", sessionActive: true, items: [], totals: { grossMinor: 0 } };
const details = {
  currentTotalMinor: 2700,
  currentCartVersion: 4,
  currentPriceFingerprint: "f".repeat(64),
  acknowledgementRequired: true,
  priceChanges: [
    { cartItemId: "i", productId: "p", component: "PRODUCT_PRICE", name: "Salata", previous: 1300, current: 1350 },
  ],
  cart,
};

describe("problemKind", () => {
  it.each([
    ["TABLE_SESSION_NOT_ACTIVE", 409, "sessionClosed"],
    ["TABLE_SESSION_CLOSING", 409, "sessionClosed"],
    ["PRODUCT_UNAVAILABLE", 409, "productUnavailable"],
    ["TAX_DATA_MISSING", 409, "productUnavailable"],
    ["CART_VERSION_CONFLICT", 409, "cartChanged"],
    ["CART_ALREADY_CHECKED_OUT", 409, "cartAlreadyOrdered"],
    ["CART_EMPTY", 422, "cartEmpty"],
    ["PRICE_CHANGED", 409, "priceChanged"],
    ["QUANTITY_LIMIT_EXCEEDED", 422, "limitExceeded"],
    ["CANCELLATION_NOT_ALLOWED", 409, "cannotCancel"],
    ["CANCELLATION_ALREADY_PENDING", 409, "cancelPending"],
    ["ORDER_ALREADY_CANCELLED", 409, "alreadyCancelled"],
    ["ORDER_NOT_FOUND", 404, "notFound"],
    ["IDEMPOTENCY_CONFLICT", 409, "conflict"],
    ["RATE_LIMIT_EXCEEDED", 429, "rateLimited"],
    ["DEPENDENCY_UNAVAILABLE", 503, "unavailable"],
  ])("names %s (%i) as %s", (code, status, kind) => {
    expect(problemKind(new ApiError(status, { code }))).toBe(kind);
  });

  it("falls back on the HTTP status when there is no known code", () => {
    expect(problemKind(new ApiError(0))).toBe("offline");
    expect(problemKind(new ApiError(401))).toBe("sessionEnded");
    expect(problemKind(new ApiError(404))).toBe("notFound");
    expect(problemKind(new ApiError(409))).toBe("conflict");
    expect(problemKind(new ApiError(429))).toBe("rateLimited");
    expect(problemKind(new ApiError(400))).toBe("invalidInput");
    expect(problemKind(new ApiError(422, { code: "VALIDATION_ERROR" }))).toBe("invalidInput");
    expect(problemKind(new ApiError(502))).toBe("unavailable");
    expect(problemKind(new ApiError(500))).toBe("unavailable");
    expect(problemKind(new ApiError(500, { code: "INTERNAL_ERROR" }))).toBe("unknown");
    expect(problemKind(new ApiError(403))).toBe("unknown");
    expect(problemKind(new Error("boom"))).toBe("unknown");
  });

  it("knows a vanished guest session", () => {
    expect(isSessionEnded(new ApiError(401))).toBe(true);
    expect(isSessionEnded(new ApiError(409, { code: "TABLE_SESSION_NOT_ACTIVE" }))).toBe(false);
  });
});

describe("outcomeUnknown", () => {
  it("is true when there was no answer or the server itself failed", () => {
    expect(outcomeUnknown(new ApiError(0))).toBe(true);
    expect(outcomeUnknown(new ApiError(500, { code: "INTERNAL_ERROR" }))).toBe(true);
    expect(outcomeUnknown(new ApiError(502))).toBe(true);
    expect(outcomeUnknown(new ApiError(504))).toBe(true);
    expect(outcomeUnknown(new ApiError(503))).toBe(true);
    expect(outcomeUnknown(new Error("not an api error"))).toBe(true);
  });

  it("is false for a definite answer, including the Order service's own fail-closed 503", () => {
    expect(outcomeUnknown(new ApiError(409, { code: "PRICE_CHANGED" }))).toBe(false);
    expect(outcomeUnknown(new ApiError(422, { code: "CART_EMPTY" }))).toBe(false);
    expect(outcomeUnknown(new ApiError(429, { code: "RATE_LIMIT_EXCEEDED" }))).toBe(false);
    expect(outcomeUnknown(new ApiError(503, { code: "DEPENDENCY_UNAVAILABLE" }))).toBe(false);
  });
});

describe("priceChangedDetails", () => {
  it("reads the changes, the new total, the fingerprint and the current cart", () => {
    expect(priceChangedDetails(new ApiError(409, { code: "PRICE_CHANGED", details }))).toMatchObject({
      currentTotalMinor: 2700,
      currentCartVersion: 4,
      currentPriceFingerprint: "f".repeat(64),
      acknowledgementRequired: true,
      priceChanges: [{ component: "PRODUCT_PRICE", previous: 1300, current: 1350 }],
    });
  });

  it("is null for another error, without details or with unusable details", () => {
    expect(priceChangedDetails(new Error("x"))).toBeNull();
    expect(priceChangedDetails(new ApiError(409, { code: "CART_VERSION_CONFLICT", details }))).toBeNull();
    expect(priceChangedDetails(new ApiError(409, { code: "PRICE_CHANGED" }))).toBeNull();
    expect(priceChangedDetails(new ApiError(409, { code: "PRICE_CHANGED", details: { ...details, currentTotalMinor: "27" } }))).toBeNull();
    expect(priceChangedDetails(new ApiError(409, { code: "PRICE_CHANGED", details: { ...details, priceChanges: "x" } }))).toBeNull();
    expect(priceChangedDetails(new ApiError(409, { code: "PRICE_CHANGED", details: { ...details, cart: null } }))).toBeNull();
  });

  it("treats a missing acknowledgement flag as not required", () => {
    const rest = Object.fromEntries(Object.entries(details).filter(([key]) => key !== "acknowledgementRequired"));
    expect(priceChangedDetails(new ApiError(409, { code: "PRICE_CHANGED", details: rest }))?.acknowledgementRequired).toBe(false);
  });
});
