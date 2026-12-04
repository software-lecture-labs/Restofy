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
  expect(screen.getByRole("status")).toHaveTextContent("Masa oturumu açılıyor…");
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

const openedResponse = (id: string, csrf = "c".repeat(43)) =>
  new Response(JSON.stringify({ tableSession: { restaurantId: id }, csrfToken: csrf }), { status: 201 });
const secondRestaurant = "87654321-4321-4321-4321-210987654321";

it("opens a second QR scanned in the same tab after the first one failed", async () => {
  request.mockResolvedValueOnce(new Response(null, { status: 404 })).mockResolvedValueOnce(openedResponse(restaurantId));
  renderMenu(<StrictMode><QrEntryScreen /></StrictMode>);
  expect(await screen.findByRole("alert")).toBeInTheDocument();
  expect(window.location.hash).toBe("");

  window.location.hash = "#token=" + "b".repeat(43);
  await waitFor(() => expect(replace).toHaveBeenCalledWith("/menu/" + restaurantId));
  expect(request).toHaveBeenCalledTimes(2);
  expect(JSON.parse(String(request.mock.calls[1][1].body))).toEqual({ qrToken: "b".repeat(43) });
  expect(window.location.hash).toBe("");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("clears the new fragment before sending, and sends one request per scan", async () => {
  request.mockResolvedValueOnce(new Response(null, { status: 404 }));
  renderMenu(<QrEntryScreen />);
  await screen.findByRole("alert");
  let hashWhenSent = "unset";
  request.mockImplementationOnce(() => {
    hashWhenSent = window.location.hash;
    return Promise.resolve(openedResponse(restaurantId));
  });
  window.location.hash = "#token=" + "d".repeat(43);
  await waitFor(() => expect(replace).toHaveBeenCalled());
  expect(hashWhenSent).toBe("");
  expect(request).toHaveBeenCalledTimes(2);
});

it("lets the newest scan win when an older answer arrives late", async () => {
  let resolveFirst: (value: Response) => void = () => undefined;
  request
    .mockImplementationOnce(() => new Promise<Response>((resolve) => { resolveFirst = resolve; }))
    .mockResolvedValueOnce(openedResponse(secondRestaurant));
  renderMenu(<QrEntryScreen />);
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  const firstSignal = request.mock.calls[0][1].signal as AbortSignal;

  window.location.hash = "#token=" + "e".repeat(43);
  await waitFor(() => expect(replace).toHaveBeenCalledWith("/menu/" + secondRestaurant));
  expect(firstSignal.aborted).toBe(true);

  resolveFirst(openedResponse(restaurantId));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(replace).toHaveBeenCalledTimes(1);
  expect(replace).not.toHaveBeenCalledWith("/menu/" + restaurantId);
});

it("does not let a late failure of an older scan replace the newer result", async () => {
  let rejectFirst: (reason: unknown) => void = () => undefined;
  request
    .mockImplementationOnce(() => new Promise<Response>((_, reject) => { rejectFirst = reject; }))
    .mockResolvedValueOnce(openedResponse(restaurantId));
  renderMenu(<QrEntryScreen />);
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  window.location.hash = "#token=" + "f".repeat(43);
  await waitFor(() => expect(replace).toHaveBeenCalledWith("/menu/" + restaurantId));
  rejectFirst(new TypeError("network"));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("ignores a hash change that carries no fragment", async () => {
  request.mockResolvedValueOnce(new Response(null, { status: 404 }));
  renderMenu(<QrEntryScreen />);
  await screen.findByRole("alert");
  window.dispatchEvent(new HashChangeEvent("hashchange"));
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(request).toHaveBeenCalledTimes(1);
});

it("shares the newest QR proof with menu activity and Order without another lookup", async () => {
  const { resetGuestSession, noteGuestActivity } = await import("../api/guest-session");
  const { guestRequest } = await import("@/shared/lib/api");
  resetGuestSession();
  const proof = "k".repeat(43);
  request.mockResolvedValueOnce(openedResponse(restaurantId))
    .mockResolvedValueOnce(openedResponse(secondRestaurant, proof))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(new Response("{}", { status: 200 }));
  renderMenu(<QrEntryScreen />);
  await waitFor(() => expect(replace).toHaveBeenCalledWith(`/menu/${restaurantId}`));
  window.location.hash = "#token=" + "g".repeat(43);
  await waitFor(() => expect(replace).toHaveBeenCalledWith(`/menu/${secondRestaurant}`));

  noteGuestActivity(0);
  await guestRequest("/api/v1/carts/current/items", { method: "POST" });

  expect(request).toHaveBeenCalledTimes(4);
  expect(request.mock.calls[2][0]).toBe("/api/v1/qr/guest-sessions/activity");
  expect(request.mock.calls[3][0]).toBe("/api/v1/carts/current/items");
  for (const [, init] of request.mock.calls.slice(2)) expect(init.headers).toEqual({ "X-Guest-CSRF": proof });
  expect(JSON.stringify({ ...window.localStorage, ...window.sessionStorage })).not.toContain(proof);
});
