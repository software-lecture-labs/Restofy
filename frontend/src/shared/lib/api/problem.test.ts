import { describe, expect, it } from "vitest";
import { ApiError } from "./client";
import { problemOf } from "./problem";

describe("problemOf", () => {
  it.each([
    [0, "offline"],
    [401, "signedOut"],
    [403, "forbidden"],
    [404, "notFound"],
    [409, "conflict"],
    [429, "rateLimited"],
    [503, "unavailable"],
    [502, "unavailable"],
    [504, "unavailable"],
    [400, "unexpected"],
    [500, "unexpected"],
  ])("names status %i %s", (status, kind) => {
    expect(problemOf(new ApiError(status))).toMatchObject({ kind });
  });

  it("keeps the waiting time of a rate limit", () => {
    expect(problemOf(new ApiError(429, { retryAfterSeconds: 30 }))).toEqual({ kind: "rateLimited", retryAfter: 30 });
  });

  it("does not guess what an unknown failure was", () => {
    expect(problemOf(new TypeError("x"))).toEqual({ kind: "unexpected" });
  });
});
