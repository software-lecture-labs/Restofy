import { apiBaseUrl } from "@/shared/lib/api";

/**
 * The guest side of the QR Service: the CSRF proof of the guest session and the "the guest is still here" signal.
 *
 * The proof is a value for the X-Guest-CSRF header, not a credential (the credential is the HttpOnly `restofy_guest`
 * cookie, which this code cannot read). The page cannot read the proof's cookie either (Path=/api/v1), so the QR
 * Service returns it in the body of the session open and from GET /guest-sessions/csrf after a reload. It is kept in
 * memory only: never in browser storage, never in a log. The staff client's CSRF handling is not used for guests.
 */
const BASE = "/api/v1/qr";
const PROOF = /^[A-Za-z0-9_-]{43}$/;
const MIN_GAP_MS = 90_000;

let proof: string | null = null;
let lastSentAt = Number.NEGATIVE_INFINITY;
let inFlight = false;

/** The one place a QR URL is built: same base as the menu requests, so both always go to the same Gateway. */
export function qrUrl(path: string): string {
  return `${apiBaseUrl}${BASE}${path}`;
}

export function rememberGuestProof(value: unknown): void {
  proof = typeof value === "string" && PROOF.test(value) ? value : null;
}

export function forgetGuestProof(): void {
  proof = null;
}

/** For tests: back to a fresh page load. */
export function resetGuestSession(): void {
  proof = null;
  lastSentAt = Number.NEGATIVE_INFINITY;
  inFlight = false;
}

async function loadProof(): Promise<string | null> {
  const response = await fetch(qrUrl("/guest-sessions/csrf"), {
    credentials: "include",
    cache: "no-store",
    redirect: "error",
    referrerPolicy: "no-referrer",
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    return null;
  }
  const body: unknown = await response.json();
  const value = typeof body === "object" && body !== null && "csrfToken" in body ? body.csrfToken : null;
  rememberGuestProof(value);
  return proof;
}

async function post(): Promise<Response> {
  return fetch(qrUrl("/guest-sessions/activity"), {
    method: "POST",
    credentials: "include",
    cache: "no-store",
    redirect: "error",
    referrerPolicy: "no-referrer",
    headers: { "X-Guest-CSRF": proof ?? "" },
  });
}

async function send(): Promise<void> {
  if (proof === null && (await loadProof()) === null) return;
  let response = await post();
  if (response.status === 403) {
    // The proof may be stale (another tab scanned again): ask once for the current one.
    await response.body?.cancel().catch(() => undefined);
    forgetGuestProof();
    if ((await loadProof()) === null) return;
    response = await post();
  }
  await response.body?.cancel().catch(() => undefined);
  // 401: no usable guest cookie; 404: the session is gone (its cookies were cleared). Either way the proof is stale.
  if (response.status === 401 || response.status === 404) forgetGuestProof();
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
  send()
    .catch(() => undefined)
    .finally(() => {
      inFlight = false;
    });
}
