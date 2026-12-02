import { describe, expect, it } from "vitest";
import { ApiError } from "@/shared/lib/api";
import { isKnownBlocker, isKnownReasonCode, isUncertain, knownCodeOf, waiterProblemOf } from "./problems";

describe("waiterProblemOf", () => {
  it("keeps the kind, the status and the details of the service", () => {
    const error = new ApiError(409, { code: "CLOSURE_BLOCKED", details: { blockers: ["UNPAID_BALANCE"] } });
    expect(waiterProblemOf(error)).toEqual({
      kind: "conflict",
      status: 409,
      code: "CLOSURE_BLOCKED",
      blockers: ["UNPAID_BALANCE"],
    });
  });

  it("keeps the waiting time of a rate limit", () => {
    expect(waiterProblemOf(new ApiError(429, { retryAfterSeconds: 12, code: "RATE_LIMITED" }))).toMatchObject({
      kind: "rateLimited",
      retryAfter: 12,
    });
  });

  it("does not guess what an unknown failure was", () => {
    expect(waiterProblemOf(new Error("x"))).toEqual({ kind: "unexpected", status: -1 });
  });
});

describe("isUncertain", () => {
  it.each([
    [{ kind: "unavailable", status: 504, code: "SERVE_RESULT_UNKNOWN" }, true],
    [{ kind: "unavailable", status: 502, code: "CLOSE_RESULT_UNKNOWN" }, true],
    [{ kind: "conflict", status: 409, code: "SERVE_IN_PROGRESS" }, true],
    [{ kind: "conflict", status: 409, code: "COMMAND_IN_PROGRESS" }, true],
    [{ kind: "offline", status: 0 }, true],
    [{ kind: "unexpected", status: 500 }, true],
    [{ kind: "unavailable", status: 503, code: "DEPENDENCY_RATE_LIMITED" }, false],
    [{ kind: "unavailable", status: 502, code: "DEPENDENCY_REJECTED" }, false],
    [{ kind: "conflict", status: 409, code: "VERSION_CONFLICT" }, false],
    [{ kind: "rateLimited", status: 429 }, false],
  ] as const)("%o is uncertain: %s", (problem, expected) => {
    expect(isUncertain(problem)).toBe(expected);
  });
});

describe("codes", () => {
  it("recognises only codes the panel can explain", () => {
    expect(knownCodeOf({ kind: "conflict", status: 409, code: "ORDER_ALREADY_SERVED" })).toBe("ORDER_ALREADY_SERVED");
    expect(knownCodeOf({ kind: "conflict", status: 409, code: "SOMETHING_NEW" })).toBeNull();
    expect(knownCodeOf({ kind: "conflict", status: 409 })).toBeNull();
    expect(isKnownBlocker("UNPAID_BALANCE")).toBe(true);
    expect(isKnownBlocker("NEW_BLOCKER")).toBe(false);
    expect(isKnownReasonCode("WAIT_TOO_LONG")).toBe(true);
    expect(isKnownReasonCode("SOMETHING")).toBe(false);
  });
});
