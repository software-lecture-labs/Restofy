import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { noteGuestActivity, qrUrl, rememberGuestProof, resetGuestSession } from "./guest-session";

const PROOF = "p".repeat(43);
const OTHER = "q".repeat(43);
const fetchMock = vi.fn();

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  fetchMock.mockReset();
  resetGuestSession();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("noteGuestActivity", () => {
  it("posts with the guest CSRF header and the browser's own cookies, and no body", async () => {
    rememberGuestProof(PROOF);
    fetchMock.mockResolvedValue(json({}));
    noteGuestActivity(0);
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/v1/qr/guest-sessions/activity");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("include");
    expect(init.headers).toEqual({ "X-Guest-CSRF": PROOF });
    expect(init.body).toBeUndefined();
  });

  it("asks for the proof after a reload, then posts", async () => {
    fetchMock.mockResolvedValueOnce(json({ csrfToken: PROOF })).mockResolvedValueOnce(json({}));
    noteGuestActivity(0);
    await settle();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/qr/guest-sessions/csrf");
    expect((fetchMock.mock.calls[1][1] as RequestInit).headers).toEqual({ "X-Guest-CSRF": PROOF });
  });

  it("limits the signal to one per interval", async () => {
    rememberGuestProof(PROOF);
    fetchMock.mockImplementation(() => Promise.resolve(json({})));
    noteGuestActivity(0);
    await settle();
    noteGuestActivity(30_000);
    noteGuestActivity(89_000);
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    noteGuestActivity(91_000);
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("sends nothing on its own, however long the page stays open", () => {
    vi.useFakeTimers();
    try {
      rememberGuestProof(PROOF);
      vi.advanceTimersByTime(60 * 60 * 1000);
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("refreshes a stale proof once after a 403, then retries once", async () => {
    rememberGuestProof(PROOF);
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(json({ csrfToken: OTHER }))
      .mockResolvedValueOnce(json({}));
    noteGuestActivity(0);
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect((fetchMock.mock.calls[2][1] as RequestInit).headers).toEqual({ "X-Guest-CSRF": OTHER });
  });

  it("never throws or blocks when the QR service fails", async () => {
    rememberGuestProof(PROOF);
    fetchMock.mockRejectedValue(new TypeError("offline"));
    expect(() => noteGuestActivity(0)).not.toThrow();
    await settle();
    fetchMock.mockResolvedValue(new Response(null, { status: 429 }));
    expect(() => noteGuestActivity(200_000)).not.toThrow();
    await settle();
  });

  it.each([401, 404])("forgets the proof when the guest session is gone (%s)", async (status) => {
    rememberGuestProof(PROOF);
    fetchMock.mockResolvedValueOnce(new Response(null, { status }));
    noteGuestActivity(0);
    await settle();
    fetchMock.mockResolvedValueOnce(new Response(null, { status }));
    noteGuestActivity(100_000);
    await settle();
    expect(fetchMock.mock.calls[1][0]).toBe("/api/v1/qr/guest-sessions/csrf");
  });

  it("keeps the proof in memory only and out of the console", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    rememberGuestProof(PROOF);
    fetchMock.mockResolvedValue(json({}));
    noteGuestActivity(0);
    await settle();
    expect(JSON.stringify({ ...window.localStorage })).not.toContain(PROOF);
    expect(JSON.stringify({ ...window.sessionStorage })).not.toContain(PROOF);
    expect(document.cookie).not.toContain(PROOF);
    expect(log).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    log.mockRestore();
    error.mockRestore();
  });

  it("ignores a malformed proof", async () => {
    rememberGuestProof("not a proof");
    fetchMock.mockResolvedValueOnce(json({ csrfToken: "short" }));
    noteGuestActivity(0);
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("qrUrl", () => {
  it("starts from the shared API base, which is empty by default", () => {
    expect(qrUrl("/x")).toBe("/api/v1/qr/x");
  });
});
