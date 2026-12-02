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

/**
 * status 0 means the request never got an answer (offline, gateway down, blocked by CORS, timeout): for a changing
 * request the outcome is then unknown. The staff client never reads an error body; the guest client fills the optional
 * fields from the service's error body (machine-readable code, details object) and the Retry-After header.
 */
export class ApiError extends Error {
  readonly code?: string;
  readonly retryAfterSeconds?: number;

  constructor(
    readonly status: number,
    codeOrRetryAfter?: string | number,
    readonly details?: Record<string, unknown>,
    retryAfterSeconds?: number,
  ) {
    super(`API request failed (${status})`);
    this.name = "ApiError";
    this.code = typeof codeOrRetryAfter === "string" ? codeOrRetryAfter : undefined;
    this.retryAfterSeconds = typeof codeOrRetryAfter === "number" ? codeOrRetryAfter : retryAfterSeconds;
  }

  get retryAfter(): number | undefined {
    return this.retryAfterSeconds;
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

async function change(method: ChangingMethod, path: string, body: unknown): Promise<Response> {
  const attempt = async () =>
    send(path, {
      method,
      headers: { "Content-Type": "application/json", "X-CSRF-TOKEN": await loadCsrfToken() },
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
    throw new ApiError(response.status, retryAfterOf(response));
  }
  if (CSRF_ROTATING_PATHS.some((prefix) => path.startsWith(prefix))) csrfToken = null;
  return response;
}

export async function apiRequest<T = void>(path: string, { method = "GET", body }: RequestOptions = {}): Promise<T> {
  const response = await accepted(
    path,
    method === "GET" ? await send(path, { method }) : await change(method, path, body),
  );
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/** Reads a file the service makes, such as an image. */
export async function apiFile(path: string): Promise<Blob> {
  const response = await accepted(path, await send(path, { method: "GET" }));
  return response.blob();
}
