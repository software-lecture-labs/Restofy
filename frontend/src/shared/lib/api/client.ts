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

const CODE = /^[A-Z][A-Z0-9_]{0,63}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isCode = (value: unknown): value is string => typeof value === "string" && CODE.test(value);

/**
 * The machine-readable part of a refusal (RFC 9457 problem details) a screen may act on: the stable `code` of the
 * service, and for a command the id it was recorded under and the reasons that blocked it. Nothing else of the body
 * is kept, so no free text of a service ever reaches the screen.
 */
export type ProblemDetails = Readonly<{ code?: string; commandId?: string; blockers?: readonly string[] }>;

/** Keeps only well-formed codes and ids of a problem body; anything unexpected is left out. */
export function problemDetailsOf(body: unknown): ProblemDetails {
  if (typeof body !== "object" || body === null) return {};
  const { code, commandId, blockers } = body as Record<string, unknown>;
  return {
    ...(isCode(code) && { code }),
    ...(typeof commandId === "string" && UUID.test(commandId) && { commandId }),
    ...(Array.isArray(blockers) && { blockers: blockers.filter(isCode).slice(0, 20) }),
  };
}

/** Only a problem document is read; every other failed body is closed unread. */
async function detailsOf(response: Response): Promise<ProblemDetails> {
  if (!(response.headers.get("Content-Type") ?? "").includes("application/problem+json")) {
    await response.body?.cancel().catch(() => undefined);
    return {};
  }
  try {
    return problemDetailsOf(await response.json());
  } catch {
    return {};
  }
}

type ChangingMethod = "POST" | "PUT" | "PATCH" | "DELETE";

type RequestOptions = {
  method?: "GET" | ChangingMethod;
  body?: unknown;
  /** Extra headers of one endpoint, such as Idempotency-Key. They cannot replace the client's own. */
  headers?: Readonly<Record<string, string>>;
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

async function change(
  method: ChangingMethod,
  path: string,
  body: unknown,
  headers: Readonly<Record<string, string>>,
): Promise<Response> {
  const attempt = async () =>
    send(path, {
      method,
      headers: { ...headers, "Content-Type": "application/json", "X-CSRF-TOKEN": await loadCsrfToken() },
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
    // Reading or closing the body lets the connection finish, so the page can settle.
    const { code, ...details } = await detailsOf(response);
    throw new ApiError(response.status, {
      code,
      details: Object.keys(details).length > 0 ? details : undefined,
      retryAfterSeconds: retryAfterOf(response),
    });
  }
  if (CSRF_ROTATING_PATHS.some((prefix) => path.startsWith(prefix))) csrfToken = null;
  return response;
}

export async function apiRequest<T = void>(
  path: string,
  { method = "GET", body, headers = {} }: RequestOptions = {},
): Promise<T> {
  const response = await accepted(
    path,
    method === "GET" ? await send(path, { method, headers }) : await change(method, path, body, headers),
  );
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/** Reads a file the service makes, such as an image. */
export async function apiFile(path: string): Promise<Blob> {
  const response = await accepted(path, await send(path, { method: "GET" }));
  return response.blob();
}
