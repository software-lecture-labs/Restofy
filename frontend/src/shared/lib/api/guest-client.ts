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
const CSRF_PROOF = /^[A-Za-z0-9_-]{43}$/;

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
let csrfGeneration = 0;

function isCsrfProof(value: unknown): value is string {
  return typeof value === "string" && CSRF_PROOF.test(value);
}

/** The session-open answer already carries the value, which saves one round trip. */
export function rememberGuestCsrfToken(token: unknown): void {
  csrfGeneration++;
  csrfToken = isCsrfProof(token) ? Promise.resolve(token) : null;
}

/** Dropped whenever the guest session changes (a new scan, an ended session). */
export function forgetGuestCsrfToken(): void {
  csrfGeneration++;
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
      redirect: "error",
      referrerPolicy: "no-referrer",
      signal: timeoutSignal(),
    });
  } catch {
    throw new ApiError(0);
  }
}

function loadCsrfToken(): Promise<string> {
  if (csrfToken !== null) return csrfToken;

  const pending = send(CSRF_PATH, { method: "GET" })
    .then(async (response) => {
      if (!response.ok) throw await toApiError(response);
      const body: unknown = await response.json().catch(() => undefined);
      const token = isRecord(body) ? body.csrfToken : undefined;
      if (!isCsrfProof(token)) throw new ApiError(502);
      return token;
    })
    .catch((error: unknown) => {
      if (csrfToken === pending) csrfToken = null;
      throw error;
    });
  csrfToken = pending;
  return pending;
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
  return new ApiError(response.status, { code, details, retryAfterSeconds: retryAfter(response) });
}

async function change(
  path: string,
  init: RequestInit,
  headers: Record<string, string>,
  clearEndedActivity = false,
): Promise<Response> {
  const generation = csrfGeneration;
  const attempt = async (proof: Promise<string>) => {
    const token = await proof;
    // A scan in this tab may have switched the guest cookie while the old request was waiting.
    if (generation !== csrfGeneration) throw new ApiError(401);
    return send(path, { ...init, headers: { ...headers, [CSRF_HEADER]: token } });
  };

  let proof = loadCsrfToken();
  let response = await attempt(proof);
  if (response.status === 403 && generation === csrfGeneration) {
    // A rejected CSRF/Origin check runs before the action. Refresh the proof once for this session.
    await response.body?.cancel().catch(() => undefined);
    if (generation !== csrfGeneration) throw new ApiError(401);
    if (csrfToken === proof) csrfToken = null;
    proof = loadCsrfToken();
    response = await attempt(proof);
  }
  if (clearEndedActivity && (response.status === 401 || response.status === 404) && csrfToken === proof) {
    csrfToken = null;
  }
  return response;
}

/** QR reports an unusable guest as 401/404 on this route. The menu only needs to send the signal. */
export async function recordGuestActivity(): Promise<void> {
  const response = await change("/api/v1/qr/guest-sessions/activity", { method: "POST" }, {}, true);
  await response.body?.cancel().catch(() => undefined);
}

export async function guestRequest<T = void>(
  path: string,
  { method = "GET", body, idempotencyKey, withoutCsrf }: GuestRequestOptions = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
  const init = { method, body: body === undefined ? undefined : JSON.stringify(body) };
  const response = method === "GET" || withoutCsrf
    ? await send(path, { ...init, headers })
    : await change(path, init, headers);
  if (!response.ok) throw await toApiError(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}
