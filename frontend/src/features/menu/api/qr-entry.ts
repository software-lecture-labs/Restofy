import { ApiError } from "@/shared/lib/api";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Consume the fragment before making any request. Credentials never enter persistent storage. */
export function takeQrToken(): string | null {
  const fragment = window.location.hash;
  window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  const match = /^#token=([A-Za-z0-9_-]{43})$/.exec(fragment);
  return match?.[1] ?? null;
}

/** Guest bootstrap uses Origin + JSON, and must not use the staff client's CSRF retry. */
export async function openQrSession(qrToken: string): Promise<string> {
  let response: Response;
  try {
    response = await fetch("/api/v1/qr/table-sessions/open", {
      method: "POST",
      credentials: "include",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ qrToken }),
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
  return session.restaurantId;
}
