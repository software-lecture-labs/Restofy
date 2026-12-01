import { describe, expect, it } from "vitest";
import { newIdempotencyKey, PendingKey } from "./idempotency";

const SERVER_PATTERN = /^[A-Za-z0-9._:-]{8,120}$/;

describe("newIdempotencyKey", () => {
  it("makes a version 4 UUID the Order service accepts", () => {
    const key = newIdempotencyKey();
    expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(key).toMatch(SERVER_PATTERN);
  });

  it("makes a different key every time", () => {
    expect(new Set(Array.from({ length: 50 }, newIdempotencyKey)).size).toBe(50);
  });
});

describe("PendingKey", () => {
  it("returns the same key for the same request until it is released", () => {
    const pending = new PendingKey();
    const first = pending.keyFor({ a: 1 });
    expect(pending.keyFor({ a: 1 })).toBe(first);
    pending.release();
    expect(pending.keyFor({ a: 1 })).not.toBe(first);
  });

  it("gives a different request its own key", () => {
    const pending = new PendingKey();
    expect(pending.keyFor({ a: 1 })).not.toBe(pending.keyFor({ a: 2 }));
  });
});
