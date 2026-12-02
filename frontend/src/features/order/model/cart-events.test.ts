import { describe, expect, it, vi } from "vitest";
import { announceCartCount, onCartCount, unitCount } from "./cart-events";

describe("cart events", () => {
  it("tells listeners the new count until they stop listening", () => {
    const listener = vi.fn();
    const stop = onCartCount(listener);

    announceCartCount(3);
    stop();
    announceCartCount(4);

    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(3);
  });

  it("counts units, not lines", () => {
    expect(unitCount({ items: [{ quantity: 2 }, { quantity: 3 }] })).toBe(5);
    expect(unitCount({ items: [] })).toBe(0);
  });
});
