import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("API base URL", () => {
  it("sends the QR and the menu requests to the same configured gateway", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "https://gateway.example.com/");
    vi.resetModules();
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ categories: [] }), { status: 200 })));
    vi.stubGlobal("fetch", fetchMock);
    const { fetchCategories } = await import("./menu-api");
    const { openQrSession } = await import("./qr-entry");
    const { noteGuestActivity } = await import("./guest-session");
    const { rememberGuestCsrfToken } = await import("@/shared/lib/api");

    await fetchCategories("r");
    await openQrSession("a".repeat(43)).catch(() => undefined);
    rememberGuestCsrfToken("p".repeat(43));
    noteGuestActivity(0);
    await new Promise((resolve) => setTimeout(resolve, 0));

    const urls = fetchMock.mock.calls.map((call) => String(call[0]));
    expect(urls).toHaveLength(3);
    for (const url of urls) expect(url.startsWith("https://gateway.example.com/api/v1/")).toBe(true);
    const credentials = fetchMock.mock.calls.map((call) => (call[1] as RequestInit).credentials);
    expect(credentials).toEqual(["include", "include", "include"]);
  });

  it("uses the same origin when nothing is configured", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "");
    vi.resetModules();
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(new Response("{}", { status: 200 })));
    vi.stubGlobal("fetch", fetchMock);
    const { fetchCategories } = await import("./menu-api");
    const { openQrSession } = await import("./qr-entry");
    await fetchCategories("r");
    await openQrSession("a".repeat(43)).catch(() => undefined);
    expect(fetchMock.mock.calls.map((call) => String(call[0])).every((url) => url.startsWith("/api/v1/"))).toBe(true);
  });
});
