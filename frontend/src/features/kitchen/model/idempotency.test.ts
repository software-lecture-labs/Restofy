import { describe, expect, it } from "vitest";
import { ApiError } from "@/shared/lib/api";
import { CommandKeys, newCommandKey, outcomeUnknown } from "./idempotency";

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("command keys", () => {
  it("are UUID v4, the only form the Kitchen service accepts as Idempotency-Key", () => {
    const keys = new Set(Array.from({ length: 50 }, newCommandKey));
    for (const key of keys) expect(key).toMatch(UUID_V4);
    expect(keys.size).toBe(50);
  });

  it("treats only a missing answer, a timeout or a server failure as an unknown outcome", () => {
    expect(outcomeUnknown(new ApiError(0))).toBe(true);
    expect(outcomeUnknown(new ApiError(408))).toBe(true);
    expect(outcomeUnknown(new ApiError(503))).toBe(true);
    for (const known of [400, 401, 403, 404, 409, 429]) expect(outcomeUnknown(new ApiError(known))).toBe(false);
    expect(outcomeUnknown(new Error("other"))).toBe(false);
  });

  it("keeps the key of a command while its outcome is unknown and releases it once it is known", () => {
    const keys = new CommandKeys();
    const first = keys.keyFor("start:1");
    expect(keys.keyFor("start:1")).toBe(first);
    expect(keys.keyFor("ready:1")).not.toBe(first);

    keys.settle("start:1", new ApiError(0));
    expect(keys.keyFor("start:1")).toBe(first);

    keys.settle("start:1", new ApiError(429));
    expect(keys.keyFor("start:1")).toBe(first);

    keys.settle("start:1");
    expect(keys.keyFor("start:1")).not.toBe(first);
  });

  it("releases the key when the first attempt receives a refusal", () => {
    const keys = new CommandKeys();
    const first = keys.keyFor("waste:1");
    keys.settle("waste:1", new ApiError(429));
    expect(keys.keyFor("waste:1")).not.toBe(first);
  });
});
