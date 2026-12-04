import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type GuestModule = typeof import("./guest-client");
type ClientModule = typeof import("./client");

const fetchMock = vi.fn();
const PROOF = "a".repeat(43);
const NEW_PROOF = "b".repeat(43);

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
}

/** The module keeps the cached CSRF value, so every test starts from a fresh copy of both modules. */
async function load(): Promise<{ guest: GuestModule; client: ClientModule }> {
  vi.resetModules();
  const client = await import("./client");
  const guest = await import("./guest-client");
  return { guest, client };
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("guest client", () => {
  it("reads with cookies and no cache, without asking for a CSRF value", async () => {
    fetchMock.mockResolvedValueOnce(json({ items: [] }));
    const { guest } = await load();

    await expect(guest.guestRequest("/api/v1/carts/current")).resolves.toEqual({ items: [] });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v1/carts/current");
    expect(init).toMatchObject({ method: "GET", credentials: "include", cache: "no-store", redirect: "error", referrerPolicy: "no-referrer" });
    expect(init.headers).toEqual({});
  });

  it("fetches the guest CSRF value once and sends it, the idempotency key and the JSON body on a change", async () => {
    fetchMock
      .mockResolvedValueOnce(json({ csrfToken: PROOF }))
      .mockResolvedValueOnce(json({ ok: 1 }))
      .mockResolvedValueOnce(json({ ok: 2 }));
    const { guest } = await load();

    await guest.guestRequest("/api/v1/carts/current/items", {
      method: "POST",
      body: { productId: "p", quantity: 1 },
      idempotencyKey: "key-12345678",
    });
    await guest.guestRequest("/api/v1/carts/current/items/x", { method: "PATCH", body: { quantity: 2 } });

    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/qr/guest-sessions/csrf");
    const [, first] = fetchMock.mock.calls[1];
    expect(first.method).toBe("POST");
    expect(first.headers).toEqual({
      "Content-Type": "application/json",
      "Idempotency-Key": "key-12345678",
      "X-Guest-CSRF": PROOF,
    });
    expect(first.body).toBe(JSON.stringify({ productId: "p", quantity: 1 }));
    // The cached value serves the second change; no second CSRF request.
    expect(fetchMock.mock.calls.filter(([url]) => url === "/api/v1/qr/guest-sessions/csrf")).toHaveLength(1);
    expect(fetchMock.mock.calls[2][1].headers["X-Guest-CSRF"]).toBe(PROOF);
  });

  it("sends no body and no content type for a DELETE", async () => {
    fetchMock.mockResolvedValueOnce(json({ csrfToken: PROOF })).mockResolvedValueOnce(json({ ok: true }));
    const { guest } = await load();

    await guest.guestRequest("/api/v1/carts/current/items?expectedCartVersion=3", { method: "DELETE" });

    const [, init] = fetchMock.mock.calls[1];
    expect(init.method).toBe("DELETE");
    expect(init.body).toBeUndefined();
    expect(init.headers).toEqual({ "X-Guest-CSRF": PROOF });
  });

  it("uses a CSRF value handed over by the session-open answer without asking for it", async () => {
    fetchMock.mockResolvedValueOnce(json({ ok: true }));
    const { guest } = await load();
    guest.rememberGuestCsrfToken(PROOF);

    await guest.guestRequest("/api/v1/orders", { method: "POST", body: {} });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1].headers["X-Guest-CSRF"]).toBe(PROOF);
  });

  it("forgets the remembered value so the next change asks for a current one", async () => {
    fetchMock.mockResolvedValueOnce(json({ csrfToken: NEW_PROOF })).mockResolvedValueOnce(json({ ok: true }));
    const { guest } = await load();
    guest.rememberGuestCsrfToken(PROOF);
    guest.forgetGuestCsrfToken();

    await guest.guestRequest("/api/v1/orders", { method: "POST", body: {} });

    expect(fetchMock.mock.calls[1][1].headers["X-Guest-CSRF"]).toBe(NEW_PROOF);
  });

  it("shares a single in-flight proof lookup between menu activity and cart changes", async () => {
    fetchMock.mockResolvedValueOnce(json({ csrfToken: PROOF }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(json({ ok: true }));
    const { guest } = await load();

    await Promise.all([guest.recordGuestActivity(), guest.guestRequest("/api/v1/carts/current/items", { method: "POST" })]);

    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual([
      "/api/v1/qr/guest-sessions/csrf", "/api/v1/qr/guest-sessions/activity", "/api/v1/carts/current/items",
    ]);
    expect(fetchMock.mock.calls.slice(1).map(([, init]) => init.headers["X-Guest-CSRF"])).toEqual([PROOF, PROOF]);
  });

  it("does not send a changing request with a malformed proof", async () => {
    fetchMock.mockResolvedValueOnce(json({ csrfToken: "short" }));
    const { guest } = await load();
    guest.rememberGuestCsrfToken("also invalid");

    await expect(guest.guestRequest("/api/v1/orders", { method: "POST" })).rejects.toMatchObject({ status: 502 });
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual(["/api/v1/qr/guest-sessions/csrf"]);
  });

  it("does not retry a rejected write under a new scan in the same tab", async () => {
    const response = Promise.withResolvers<Response>();
    fetchMock.mockReturnValueOnce(response.promise).mockResolvedValueOnce(json({ ok: true }));
    const { guest } = await load();
    guest.rememberGuestCsrfToken(PROOF);
    const previousWrite = guest.guestRequest("/api/v1/orders", { method: "POST" });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    guest.forgetGuestCsrfToken();
    guest.rememberGuestCsrfToken(NEW_PROOF);
    response.resolve(json({}, 403));

    await expect(previousWrite).rejects.toMatchObject({ status: 403 });
    await expect(guest.guestRequest("/api/v1/orders", { method: "POST" })).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][1].headers["X-Guest-CSRF"]).toBe(NEW_PROOF);
  });

  it("opens a session without any CSRF value and never retries a 403 for it", async () => {
    fetchMock.mockResolvedValueOnce(json({ code: "ACCESS_DENIED" }, 403));
    const { guest, client } = await load();

    await expect(
      guest.guestRequest("/api/v1/qr/table-sessions/open", { method: "POST", body: { qrToken: "t" }, withoutCsrf: true }),
    ).rejects.toBeInstanceOf(client.ApiError);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1].headers).toEqual({ "Content-Type": "application/json" });
  });

  it("tries a changing request once more with a fresh CSRF value after a 403", async () => {
    fetchMock
      .mockResolvedValueOnce(json({ csrfToken: PROOF }))
      .mockResolvedValueOnce(json({ code: "ACCESS_DENIED" }, 403))
      .mockResolvedValueOnce(json({ csrfToken: NEW_PROOF }))
      .mockResolvedValueOnce(json({ ok: true }));
    const { guest } = await load();

    await expect(guest.guestRequest("/api/v1/orders", { method: "POST", body: {} })).resolves.toEqual({ ok: true });

    expect(fetchMock.mock.calls[3][1].headers["X-Guest-CSRF"]).toBe(NEW_PROOF);
  });

  it("gives up after the second 403 and reports it", async () => {
    fetchMock
      .mockResolvedValueOnce(json({ csrfToken: PROOF }))
      .mockResolvedValueOnce(json({}, 403))
      .mockResolvedValueOnce(json({ csrfToken: NEW_PROOF }))
      .mockResolvedValueOnce(json({}, 403));
    const { guest } = await load();

    await expect(guest.guestRequest("/api/v1/orders", { method: "POST", body: {} })).rejects.toMatchObject({ status: 403 });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("never retries a read after a 403", async () => {
    fetchMock.mockResolvedValueOnce(json({}, 403));
    const { guest } = await load();

    await expect(guest.guestRequest("/api/v1/orders")).rejects.toMatchObject({ status: 403 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reads the machine-readable code, the details and Retry-After from an error answer", async () => {
    fetchMock.mockResolvedValueOnce(
      json({ code: "PRICE_CHANGED", message: "never shown", details: { currentTotalMinor: 5 } }, 409, { "Retry-After": "7" }),
    );
    const { guest } = await load();

    const error = await guest.guestRequest("/api/v1/carts/current").catch((caught: unknown) => caught);

    expect(error).toMatchObject({ status: 409, code: "PRICE_CHANGED", details: { currentTotalMinor: 5 }, retryAfterSeconds: 7 });
  });

  it("copes with an error answer that is not JSON or has no usable fields", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response("<html>bad gateway</html>", { status: 502 }))
      .mockResolvedValueOnce(json({ code: 42, details: [1] }, 422, { "Retry-After": "soon" }))
      .mockResolvedValueOnce(json("text", 500));
    const { guest } = await load();

    const html = await guest.guestRequest("/a").catch((caught: unknown) => caught);
    expect(html).toMatchObject({ status: 502, code: undefined, details: undefined, retryAfterSeconds: undefined });
    const odd = await guest.guestRequest("/b").catch((caught: unknown) => caught);
    expect(odd).toMatchObject({ status: 422, code: undefined, details: undefined, retryAfterSeconds: undefined });
    const text = await guest.guestRequest("/c").catch((caught: unknown) => caught);
    expect(text).toMatchObject({ status: 500, code: undefined });
  });

  it("answers status 0 when the request never gets an answer", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const { guest } = await load();

    await expect(guest.guestRequest("/api/v1/carts/current")).rejects.toMatchObject({ status: 0 });
  });

  it("returns undefined for 204 and surfaces a failing CSRF lookup", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const { guest } = await load();
    await expect(guest.guestRequest("/x", { method: "POST", body: {}, withoutCsrf: true })).resolves.toBeUndefined();

    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(json({}, 404));
    await expect(guest.guestRequest("/y", { method: "POST", body: {} })).rejects.toMatchObject({ status: 404 });
    // A failed lookup is not cached: the next change asks again.
    fetchMock.mockResolvedValueOnce(json({ csrfToken: PROOF })).mockResolvedValueOnce(json({ done: true }));
    await expect(guest.guestRequest("/y", { method: "POST", body: {} })).resolves.toEqual({ done: true });
  });

  it("puts a timeout signal on every request", async () => {
    fetchMock.mockResolvedValueOnce(json({}));
    const { guest } = await load();

    await guest.guestRequest("/api/v1/carts/current");

    expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });
});
