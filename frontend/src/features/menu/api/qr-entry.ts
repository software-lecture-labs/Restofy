import { ApiError } from "@/shared/lib/api";
import { qrUrl } from "./guest-session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type OpenedQrSession = Readonly<{ restaurantId: string; csrfToken: unknown }>;

/** Consume the fragment before making any request. Credentials never enter persistent storage. */
export function takeQrToken(): string | null {
  const fragment = window.location.hash;
  window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  const match = /^#token=([A-Za-z0-9_-]{43})$/.exec(fragment);
  return match?.[1] ?? null;
}

/**
 * Guest bootstrap uses Origin + JSON, and must not use the staff client's CSRF retry. The caller decides whether the
 * answer is still wanted and only then remembers the CSRF proof it carries.
 */
export async function openQrSession(qrToken: string, signal?: AbortSignal): Promise<OpenedQrSession> {
  let response: Response;
  try {
    response = await fetch(qrUrl("/table-sessions/open"), {
      method: "POST",
      credentials: "include",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ qrToken }),
      signal,
    });
  } catch {
    throw new ApiError(0);
  }
  if (response.status !== 201) {
    await response.body?.cancel();
    throw new ApiError(response.status);
  }
  const body: unknown = await response.json();
  if (typeof body !== "object" || body === null || !("tableSession" in body)) throw new ApiError(0);
  const session = body.tableSession;
  if (typeof session !== "object" || session === null || !("restaurantId" in session)
      || typeof session.restaurantId !== "string" || !UUID.test(session.restaurantId)) throw new ApiError(0);
  return { restaurantId: session.restaurantId, csrfToken: "csrfToken" in body ? body.csrfToken : null };
}
