import { StrictMode } from "react";
import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { renderMenu } from "../testing/render-menu";
import { QrEntryScreen } from "./qr-entry-screen";

const replace = vi.fn();
const router = { replace };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const request = vi.fn();
const restaurantId = "12345678-1234-1234-1234-123456789012";
beforeEach(() => {
  replace.mockReset();
  request.mockReset();
  vi.stubGlobal("fetch", request);
  window.history.replaceState(null, "", "/menu#token=" + "a".repeat(43));
});
afterEach(() => vi.unstubAllGlobals());

it("opens once in StrictMode, clears the fragment and navigates using the response", async () => {
  request.mockResolvedValue(new Response(JSON.stringify({ tableSession: { restaurantId }, guestSession: {}, csrfToken: "test-only" }), { status: 201 }));
  renderMenu(<StrictMode><QrEntryScreen /></StrictMode>);
  await waitFor(() => expect(replace).toHaveBeenCalledWith("/menu/" + restaurantId));
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith("/api/v1/qr/table-sessions/open", expect.objectContaining({
    method: "POST", credentials: "include", redirect: "error",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ qrToken: "a".repeat(43) }),
  }));
  expect(window.location.hash).toBe("");
});

it("asks for a new scan when refreshed without a fragment", async () => {
  window.history.replaceState(null, "", "/menu");
  renderMenu(<QrEntryScreen />);
  expect(await screen.findByRole("alert")).toHaveTextContent("QR bağlantısı geçersiz");
  expect(request).not.toHaveBeenCalled();
});

it.each(["#token=short", "#token=" + "a".repeat(43) + "&token=duplicate"])("rejects malformed fragments", async (fragment) => {
  window.history.replaceState(null, "", "/menu" + fragment);
  renderMenu(<QrEntryScreen />);
  await screen.findByRole("alert");
  expect(request).not.toHaveBeenCalled();
  expect(window.location.hash).toBe("");
});

it.each([400, 403, 404, 409, 410, 429, 503, 500])("reports HTTP %s without retrying", async (status) => {
  request.mockResolvedValue(new Response(null, { status }));
  renderMenu(<QrEntryScreen />);
  await screen.findByRole("alert");
  expect(replace).not.toHaveBeenCalled();
  expect(request).toHaveBeenCalledTimes(1);
});

it("reports an uncertain network outcome in English", async () => {
  request.mockRejectedValue(new TypeError("network"));
  renderMenu(<QrEntryScreen />, "en");
  expect(await screen.findByRole("alert")).toHaveTextContent("could not confirm");
  expect(request).toHaveBeenCalledTimes(1);
});

it("rejects a redirect target from a malformed response", async () => {
  request.mockResolvedValue(new Response(JSON.stringify({ tableSession: { restaurantId: "//untrusted.test" } }), { status: 201 }));
  renderMenu(<QrEntryScreen />);
  await screen.findByRole("alert");
  expect(replace).not.toHaveBeenCalled();
});
