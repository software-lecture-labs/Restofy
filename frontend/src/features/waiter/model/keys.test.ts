import { describe, expect, it } from "vitest";
import { KeyRing, newIdempotencyKey } from "./keys";

describe("newIdempotencyKey", () => {
  it("fits the format the service accepts and is never the same twice", () => {
    const key = newIdempotencyKey();
    expect(key).toMatch(/^[A-Za-z0-9._:-]{8,120}$/);
    expect(newIdempotencyKey()).not.toBe(key);
  });
});

describe("KeyRing", () => {
  it("gives the same key to the same intent until it is settled", () => {
    let next = 0;
    const ring = new KeyRing(() => `key-${++next}`);

    expect(ring.keyFor("serve:1:4")).toBe("key-1");
    expect(ring.keyFor("serve:1:4")).toBe("key-1");
    expect(ring.keyFor("serve:1:5")).toBe("key-2");
    expect(ring.has("serve:1:4")).toBe(true);

    ring.settle("serve:1:4");
    expect(ring.has("serve:1:4")).toBe(false);
    expect(ring.keyFor("serve:1:4")).toBe("key-3");
  });

  it("makes real keys by default", () => {
    expect(new KeyRing().keyFor("x")).toMatch(/^w-[0-9a-f]{32}$/);
  });
});
