/**
 * A random UUID v4 for the Idempotency-Key header (the Order service accepts 8-120 letters, digits and . _ : -).
 * crypto.randomUUID only exists in secure contexts, and a phone that opens the dev server over plain HTTP in the
 * local network is not one, so the key is built from getRandomValues, which is always available.
 */
export function newIdempotencyKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Holds the key of one action (placing an order, adding a product) while its outcome is unknown. Asking again with the
 * same request reuses the key, so a repeated order or addition that was in fact accepted comes back as the same
 * result instead of a second one. A different request gets a new key; once the outcome is known the key is released.
 */
export class PendingKey {
  private current: { request: string; key: string } | null = null;

  keyFor(request: unknown): string {
    const serialized = JSON.stringify(request);
    if (this.current?.request !== serialized) this.current = { request: serialized, key: newIdempotencyKey() };
    return this.current.key;
  }

  release(): void {
    this.current = null;
  }
}
