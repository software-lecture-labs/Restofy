/**
 * Minimal client for the backend, always reached through the API Gateway. The staff session lives in HttpOnly
 * cookies, so every request carries credentials and no token is ever read or stored by this code. Changing
 * requests also send the CSRF token the Auth service issues (header X-CSRF-TOKEN).
 */

/**
 * Empty by default: requests go to this same origin and next.config.ts forwards /api to the Gateway. Setting
 * NEXT_PUBLIC_API_BASE_URL makes the browser call that address directly instead (it must then answer CORS).
 */
export const apiBaseUrl = withoutTrailingSlashes(process.env.NEXT_PUBLIC_API_BASE_URL ?? "");

function withoutTrailingSlashes(value: string): string {
  let end = value.length;
  while (end > 0 && value[end - 1] === "/") end--;
  return value.slice(0, end);
}

type ApiErrorOptions = Readonly<{
  code?: string;
  details?: Record<string, unknown>;
  retryAfterSeconds?: number;
}>;

/**
 * Status 0 means the request never got an answer (offline, gateway down, blocked by CORS, timeout).
 * Both clients can read Retry-After; the guest client also reads the error code and structured details.
 */
export class ApiError extends Error {
  readonly code?: string;
  readonly details?: Record<string, unknown>;
  readonly retryAfterSeconds?: number;

  constructor(readonly status: number, { code, details, retryAfterSeconds }: ApiErrorOptions = {}) {
    super(`API request failed (${status})`);
    this.name = "ApiError";
    this.code = code;
    this.details = details;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

function retryAfterOf(response: Response): number | undefined {
  const value = response.headers.get("Retry-After") ?? "";
  return /^\d+$/.test(value) ? Number(value) : undefined;
}

type ChangingMethod = "POST" | "PUT" | "PATCH" | "DELETE";

type RequestOptions = {
  method?: "GET" | ChangingMethod;
  body?: unknown;
  /** Sent as the Idempotency-Key header of a changing request; the caller decides when a new key is due. */
  idempotencyKey?: string;
};

const CSRF_PATH = "/api/v1/auth/csrf";

/** The Auth service issues a fresh CSRF token whenever the session changes, so the cached one is dropped then. */
const CSRF_ROTATING_PATHS = [
  "/api/v1/auth/login",
  "/api/v1/auth/refresh",
  "/api/v1/auth/logout",
  "/api/v1/auth/mfa/",
  "/api/v1/auth/password/change",
];

let csrfToken: Promise<string> | null = null;

async function send(path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(`${apiBaseUrl}${path}`, { ...init, credentials: "include", cache: "no-store" });
  } catch {
    throw new ApiError(0);
  }
}

function loadCsrfToken(): Promise<string> {
  csrfToken ??= send(CSRF_PATH, { method: "GET" })
    .then(async (response) => {
      if (!response.ok) throw new ApiError(response.status);
      const { token } = (await response.json()) as { token: string };
      return token;
    })
    .catch((error: unknown) => {
      csrfToken = null;
      throw error;
    });
  return csrfToken;
}

async function change(method: ChangingMethod, path: string, body: unknown, idempotencyKey?: string): Promise<Response> {
  const attempt = async () =>
    send(path, {
      method,
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-TOKEN": await loadCsrfToken(),
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  const response = await attempt();
  if (response.status !== 403) return response;
  // The token may simply be stale: fetch a new one and try once more.
  await response.body?.cancel().catch(() => undefined);
  csrfToken = null;
  return attempt();
}

/** Lets an answer through, or turns a refused one into an ApiError. */
async function accepted(path: string, response: Response): Promise<Response> {
  if (!response.ok) {
    // The body of an error is never read; closing it lets the connection finish, so the page can settle.
    await response.body?.cancel().catch(() => undefined);
    throw new ApiError(response.status, { retryAfterSeconds: retryAfterOf(response) });
  }
  if (CSRF_ROTATING_PATHS.some((prefix) => path.startsWith(prefix))) csrfToken = null;
  return response;
}

export async function apiRequest<T = void>(
  path: string,
  { method = "GET", body, idempotencyKey }: RequestOptions = {},
): Promise<T> {
  const response = await accepted(
    path,
    method === "GET" ? await send(path, { method }) : await change(method, path, body, idempotencyKey),
  );
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/** Reads a file the service makes, such as an image. */
export async function apiFile(path: string): Promise<Blob> {
  const response = await accepted(path, await send(path, { method: "GET" }));
  return response.blob();
}
