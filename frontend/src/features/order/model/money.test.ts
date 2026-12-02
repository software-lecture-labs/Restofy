import { describe, expect, it } from "vitest";
import { formatMinor } from "./money";

describe("formatMinor", () => {
  it("shows minor units as a currency amount in the language of the screen", () => {
    // Intl separates the symbol with a no-break space; compare with plain spaces.
    const plain = (text: string) => text.replace(/\s/g, " ");
    expect(plain(formatMinor(1300, "TRY", "tr"))).toBe("₺13,00");
    expect(plain(formatMinor(260050, "TRY", "en"))).toBe("TRY 2,600.50");
  });

  it("uses the currency's own number of minor digits", () => {
    // The yen has none: 500 minor units are 500 yen, not 5.
    expect(formatMinor(500, "JPY", "en")).toContain("500");
    expect(formatMinor(500, "JPY", "en")).not.toContain("5.00");
  });

  it("falls back to the plain number with the code for a currency the browser does not know", () => {
    expect(formatMinor(1250, "NOT-A-CODE", "tr")).toBe("12.5 NOT-A-CODE");
  });
});
