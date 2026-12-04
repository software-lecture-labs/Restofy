import { describe, expect, it } from "vitest";
import { availabilityView, formatWeight, formatNumber, formatPrice, formatPriceDelta, safeImageUrl } from "./format";

describe("formatPrice", () => {
  it("uses the product currency and the language", () => {
    expect(formatPrice(250, "TRY", "tr")).toMatch(/250,00/);
    expect(formatPrice(250, "USD", "en")).toBe("$250.00");
  });

  it("falls back to amount and code for an unknown currency", () => {
    expect(formatPrice(5, "ZZ", "en")).toBe("5 ZZ");
  });
});

describe("formatPriceDelta", () => {
  it("marks increases and decreases and leaves zero plain", () => {
    expect(formatPriceDelta(30, "USD", "en")).toBe("+$30.00");
    expect(formatPriceDelta(-5, "USD", "en")).toBe("−$5.00");
    expect(formatPriceDelta(0, "USD", "en")).toBe("$0.00");
  });
});

describe("formatNumber", () => {
  it("keeps at most two decimals", () => {
    expect(formatNumber(4.567, "en")).toBe("4.57");
  });
});

describe("safeImageUrl", () => {
  it("accepts only https addresses", () => {
    expect(safeImageUrl("https://cdn.example.test/a.jpg")).toBe("https://cdn.example.test/a.jpg");
    expect(safeImageUrl("http://cdn.example.test/a.jpg")).toBeNull();
    expect(safeImageUrl("javascript:alert(1)")).toBeNull();
    expect(safeImageUrl("not a url")).toBeNull();
    expect(safeImageUrl(null)).toBeNull();
  });
});

describe("availabilityView", () => {
  it("never shows a product as available when it cannot be ordered", () => {
    expect(availabilityView("AVAILABLE", true)).toBe("available");
    expect(availabilityView("AVAILABLE", false)).toBe("unavailable");
    expect(availabilityView("OUT_OF_STOCK", true)).toBe("outOfStock");
    expect(availabilityView("TEMPORARILY_CLOSED", false)).toBe("temporarilyClosed");
  });
});

it.each(["en", "tr"])("preserves weight precision in %s", (locale) => {
  expect(formatWeight(12.34567, locale)).toBe(locale === "en" ? "12.34567" : "12,34567");
  expect(formatPrice(12.34567, "USD", "en")).toBe("$12.35");
});
