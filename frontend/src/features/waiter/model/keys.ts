/**
 * A fresh Idempotency-Key: 8–120 characters of letters, digits and `. _ : -` (`IdempotencyKeys` of the Waiter service).
 * `getRandomValues` also works on a plain-HTTP address in the restaurant's network, where `randomUUID` does not.
 */
export function newIdempotencyKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return `w-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * Remembers the key of each intended command until its answer is certain. Asking again for the same intent (the same
 * command with the same body) after a lost answer reuses the key, so the service recognises the repeat instead of
 * doing the work twice. A changed body is a new intent and gets a new key, as the service requires.
 */
export class KeyRing {
  private readonly keys = new Map<string, string>();

  constructor(private readonly create: () => string = newIdempotencyKey) {}

  keyFor(intent: string): string {
    let key = this.keys.get(intent);
    if (!key) {
      key = this.create();
      this.keys.set(intent, key);
    }
    return key;
  }

  settle(intent: string): void {
    this.keys.delete(intent);
  }

  has(intent: string): boolean {
    return this.keys.has(intent);
  }
}
