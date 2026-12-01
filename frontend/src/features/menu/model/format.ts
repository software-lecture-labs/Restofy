import type { AvailabilityStatus } from "./types";

/**
 * A price in the product's own currency and the active language. A currency code the platform does not know (the Menu
 * Service stores any three letters) is shown as plain "amount CODE" rather than guessed.
 */
export function formatPrice(amount: number, currency: string, locale: string): string {
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency }).format(amount);
  } catch {
    return `${new Intl.NumberFormat(locale).format(amount)} ${currency}`;
  }
}

/** A price difference: "+₺5,00", and nothing special for zero. */
export function formatPriceDelta(amount: number, currency: string, locale: string): string {
  const text = formatPrice(Math.abs(amount), currency, locale);
  if (amount > 0) return `+${text}`;
  if (amount < 0) return `−${text}`;
  return text;
}

export function formatNumber(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);
}

/** Only https images are shown: the page itself is served over https and mixed content would be blocked anyway. */
export function safeImageUrl(url: string | null): string | null {
  if (url === null) return null;
  try {
    return new URL(url).protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

/** What a customer should read about the product's state; nothing is shown as orderable that the Menu says is not. */
export type AvailabilityView = "available" | "outOfStock" | "temporarilyClosed" | "unavailable";

export function availabilityView(availability: AvailabilityStatus, canOrder: boolean): AvailabilityView {
  if (availability === "OUT_OF_STOCK") return "outOfStock";
  if (availability === "TEMPORARILY_CLOSED") return "temporarilyClosed";
  return canOrder ? "available" : "unavailable";
}

/** Preserve the precision of the numeric weight received from the API. */
export function formatWeight(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumSignificantDigits: 21 }).format(value);
}
