import { ApiError } from "@/shared/lib/api";

/**
 * A random UUID v4: the Kitchen service takes exactly one UUID as Idempotency-Key. crypto.randomUUID exists only in
 * secure contexts (a tablet opening the dev server over plain HTTP is not one), so the key is built from
 * getRandomValues, which is always there.
 */
export function newCommandKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Whether the service may have carried out the command although no answer said so: no answer at all, a timeout or a
 * server failure. Then the same key must be used again, so that the service recognises a repeat instead of applying it
 * a second time. A refusal only describes the attempt that received it.
 */
export function outcomeUnknown(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 0 || error.status === 408 || error.status >= 500);
}

/**
 * The keys of the commands whose outcome is still unknown, by what they ask for. Asking for the same thing again reuses
 * its key; a known outcome releases it, so the next decision is a new command.
 */
export class CommandKeys {
  private readonly pending = new Map<string, { key: string; uncertain: boolean }>();

  keyFor(command: string): string {
    let entry = this.pending.get(command);
    if (!entry) {
      entry = { key: newCommandKey(), uncertain: false };
      this.pending.set(command, entry);
    }
    return entry.key;
  }

  settle(command: string, error?: unknown): void {
    const entry = this.pending.get(command);
    if (!entry) return;
    if (outcomeUnknown(error)) {
      entry.uncertain = true;
    } else if (error === undefined || !entry.uncertain) {
      this.pending.delete(command);
    }
  }
}
