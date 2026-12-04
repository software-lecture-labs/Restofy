import { expect, it } from "vitest";
import { businessDayRange } from "./business-day";

it("includes the first hours of the Istanbul business day", () => {
  expect(businessDayRange("2026-12-02", "Europe/Istanbul")).toEqual({
    from: "2026-12-01T21:00:00.000Z", to: "2026-12-02T21:00:00.000Z",
  });
});

it("uses the next local midnight even when the clocks go back", () => {
  expect(businessDayRange("2026-10-25", "Europe/Berlin")).toEqual({
    from: "2026-10-24T22:00:00.000Z", to: "2026-10-25T23:00:00.000Z",
  });
});
