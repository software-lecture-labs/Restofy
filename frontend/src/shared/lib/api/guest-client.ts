import { ApiError, apiBaseUrl } from "./client";

/**
 * Client for the QR guest (the customer at a table). The guest is identified by the HttpOnly cookie restofy_guest the
 * QR service sets, so this code never sees or stores a credential. Changing requests also carry the guest CSRF value
 * as X-Guest-CSRF: the cookie that holds it is scoped to /api/v1 and therefore unreadable for the page, so the QR
 * service hands the value out in the body of the session-open answer and of GET /guest-sessions/csrf.
 *
 * Unlike the staff client this one reads the service's error body, because the customer must be told apart a changed
 * price, a sold-out product, a closed table session and a rate limit.
 */

const CSRF_PATH = "/api/v1/qr/guest-sessions/csrf";
const CSRF_HEADER = "X-Guest-CSRF";

/** A request that is still unanswered after this long is treated as having no answer (status 0). */
export const GUEST_REQUEST_TIMEOUT_MS = 15_000;

type GuestMethod = "GET" | "POST" | "PATCH" | "DELETE";

type GuestRequestOptions = {
  method?: GuestMethod;
  body?: unknown;
  /** Sent as the Idempotency-Key header; the caller decides when a new key is due (see the order feature). */
  idempotencyKey?: string;
  /** Opening a session is the one changing call made before the guest has a CSRF proof; it carries none. */
  withoutCsrf?: boolean;
};

let csrfToken: Promise<string> | null = null;

/** The session-open answer already carries the value, which saves one round trip. */
export function rememberGuestCsrfToken(token: string): void {
  csrfToken = Promise.resolve(token);
}

/** Dropped whenever the guest session changes (a new scan, an ended session). */
export function forgetGuestCsrfToken(): void {
  csrfToken = null;
}

function timeoutSignal(): AbortSignal | undefined {
  return typeof AbortSignal !== "undefined" && "timeout" in AbortSignal
    ? AbortSignal.timeout(GUEST_REQUEST_TIMEOUT_MS)
    : undefined;
}

async function send(path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(`${apiBaseUrl}${path}`, {
      ...init,
      credentials: "include",
      cache: "no-store",
      signal: timeoutSignal(),
    });
  } catch {
    throw new ApiError(0);
  }
}

function loadCsrfToken(): Promise<string> {
  csrfToken ??= send(CSRF_PATH, { method: "GET" })
    .then(async (response) => {
      if (!response.ok) throw await toApiError(response);
      const { csrfToken: token } = (await response.json()) as { csrfToken: string };
      return token;
    })
    .catch((error: unknown) => {
      csrfToken = null;
      throw error;
    });
  return csrfToken;
}

function retryAfter(response: Response): number | undefined {
  const seconds = Number(response.headers.get("Retry-After"));
  return Number.isFinite(seconds) && seconds > 0 ? seconds : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Only the machine-readable code and the details object are used; the service's text is never shown to the customer. */
async function toApiError(response: Response): Promise<ApiError> {
  let code: string | undefined;
  let details: Record<string, unknown> | undefined;
  try {
    const body: unknown = await response.json();
    if (isRecord(body)) {
      if (typeof body.code === "string") code = body.code;
      if (isRecord(body.details)) details = body.details;
    }
  } catch {
    // An answer without a JSON body (a proxy error page, for example) simply has no code.
  }
  return new ApiError(response.status, code, details, retryAfter(response));
}

async function attempt(
  path: string,
  { method = "GET", body, idempotencyKey, withoutCsrf }: GuestRequestOptions,
): Promise<Response> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
  if (method !== "GET" && !withoutCsrf) headers[CSRF_HEADER] = await loadCsrfToken();
  return send(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

export async function guestRequest<T = void>(path: string, options: GuestRequestOptions = {}): Promise<T> {
  let response = await attempt(path, options);
  if (response.status === 403 && options.method && options.method !== "GET" && !options.withoutCsrf) {
    // A 403 on a changing request comes from the CSRF/Origin check, before anything ran, so asking again with a fresh
    // proof cannot repeat the action. The cached proof may simply be stale.
    await response.body?.cancel().catch(() => undefined);
    forgetGuestCsrfToken();
    response = await attempt(path, options);
  }
  if (!response.ok) throw await toApiError(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}
