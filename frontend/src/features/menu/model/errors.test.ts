import { describe, expect, it } from "vitest";
import { ApiError } from "@/shared/lib/api";
import { isRetryable, menuErrorKind } from "./errors";

describe("menuErrorKind", () => {
  it.each([
    [0, "offline"],
    [400, "invalidLink"],
    [404, "session"],
    [429, "tooManyRequests"],
    [503, "unverified"],
    [500, "unknown"],
  ])("maps status %s to %s", (status, kind) => {
    expect(menuErrorKind(new ApiError(status))).toBe(kind);
  });

  it("treats anything else as unknown", () => {
    expect(menuErrorKind(new Error("boom"))).toBe("unknown");
  });

  it("does not offer a retry for a missing session or a bad link", () => {
    expect(isRetryable("session")).toBe(false);
    expect(isRetryable("invalidLink")).toBe(false);
    expect(isRetryable("offline")).toBe(true);
  });
});
