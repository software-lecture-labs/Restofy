import { forgetGuestCsrfToken, recordGuestActivity } from "@/shared/lib/api";

const MIN_GAP_MS = 90_000;

let lastSentAt = Number.NEGATIVE_INFINITY;
let inFlight = false;

/** For tests: back to a fresh page load. */
export function resetGuestSession(): void {
  forgetGuestCsrfToken();
  lastSentAt = Number.NEGATIVE_INFINITY;
  inFlight = false;
}

/**
 * Tells the QR Service that the guest did something on purpose (chose a category, searched, opened a product, asked
 * for more). It is called only from such handlers, never on a timer, and at most once per {@link MIN_GAP_MS}, so an
 * open but untouched page never keeps a table alive. Best effort: a failure is ignored and never blocks the menu.
 */
export function noteGuestActivity(now: number = Date.now()): void {
  if (inFlight || now - lastSentAt < MIN_GAP_MS) return;
  lastSentAt = now;
  inFlight = true;
  recordGuestActivity()
    .catch(() => undefined)
    .finally(() => {
      inFlight = false;
    });
}
