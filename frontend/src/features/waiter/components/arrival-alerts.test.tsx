import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aCall, anOrder, aTable } from "../testing/fixtures";
import { renderWaiter } from "../testing/render-waiter";

vi.mock("@/features/auth", () => ({ useStaffRole: () => "WAITER" }));
vi.mock("next/navigation", () => ({ usePathname: () => "/admin/waiter" }));
const chime = vi.hoisted(() => ({ playChime: vi.fn(), unlockChime: vi.fn() }));
vi.mock("../model/chime", () => chime);
const api = vi.hoisted(() => ({
  listAllTables: vi.fn(),
  listOpenCalls: vi.fn(),
  listAwaitingDelivery: vi.fn(),
}));
vi.mock("../api/waiter-api", () => api);

import { ARRIVAL_LIFETIME } from "./arrival-alerts";
import { BOARD_INTERVAL } from "../hooks/use-waiter-board";

const settle = () => act(async () => {});
const nextRound = () => act(async () => vi.advanceTimersByTime(BOARD_INTERVAL));
const region = () => screen.getByRole("region", { name: "Yeni gelenler" });

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  document.title = "Garson | Restofy";
  chime.playChime.mockReset();
  chime.unlockChime.mockReset();
  api.listAllTables.mockReset().mockResolvedValue([aTable(), aTable({ id: "t9", tableNumber: "9" })]);
  api.listOpenCalls.mockReset().mockResolvedValue([aCall()]);
  api.listAwaitingDelivery.mockReset().mockResolvedValue([]);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("arrival alerts", () => {
  it("say nothing about what was there when the panel opened, but count it in the tab title", async () => {
    renderWaiter(<p>screen</p>);
    await settle();

    expect(within(region()).queryByText("Göster")).not.toBeInTheDocument();
    expect(document.title).toBe("(1) Garson | Restofy");
  });

  it("show a new call and a newly ready order, read them out and lead to their screen", async () => {
    renderWaiter(<p>screen</p>);
    await settle();

    api.listOpenCalls.mockResolvedValue([aCall(), aCall({ id: "c2", tableId: "t9", tableSessionId: "x", type: "BILL" })]);
    api.listAwaitingDelivery.mockResolvedValue([anOrder()]);
    await nextRound();

    const alerts = region();
    expect(within(alerts).getByText("Masa 9 · Hesap")).toBeInTheDocument();
    expect(within(alerts).getByText("Masa 12 · Sipariş #A-1042")).toBeInTheDocument();
    expect(within(alerts).getByText("Servise hazır: Masa 12 · Sipariş #A-1042")).toHaveAttribute("aria-live", "polite");
    const links = within(alerts).getAllByRole("link", { name: "Göster" });
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/admin/waiter/calls", "/admin/waiter/queue"]);
    expect(document.title).toBe("(3) Garson | Restofy");
    // Sound is off until the person switches it on.
    expect(chime.playChime).not.toHaveBeenCalled();
  });

  it("go away when dismissed, and by themselves after a while", async () => {
    renderWaiter(<p>screen</p>);
    await settle();
    api.listOpenCalls.mockResolvedValue([aCall(), aCall({ id: "c2" }), aCall({ id: "c3" })]);
    await nextRound();

    const close = within(region()).getAllByRole("button", { name: "Uyarıyı kapat" });
    expect(close).toHaveLength(2);
    fireEvent.click(close[0]);
    expect(within(region()).getAllByRole("button", { name: "Uyarıyı kapat" })).toHaveLength(1);

    await act(async () => vi.advanceTimersByTime(ARRIVAL_LIFETIME));
    expect(within(region()).queryByRole("button", { name: "Uyarıyı kapat" })).not.toBeInTheDocument();
  });

  it("chime for new arrivals once sound is switched on, and remember that choice", async () => {
    renderWaiter(<p>screen</p>);
    await settle();

    const toggle = screen.getByRole("button", { name: "Sesli uyarı" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(toggle);
    expect(chime.unlockChime).toHaveBeenCalledOnce();
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(localStorage.getItem("waiter.sound")).toBe("on");

    api.listOpenCalls.mockResolvedValue([aCall(), aCall({ id: "c2" })]);
    await nextRound();
    expect(chime.playChime).toHaveBeenCalledOnce();

    // The same arrivals do not chime again on the next reading.
    await nextRound();
    expect(chime.playChime).toHaveBeenCalledOnce();

    fireEvent.click(toggle);
    expect(localStorage.getItem("waiter.sound")).toBe("off");
  });

  it("let a remembered sound choice play after a reload: a refused attempt is repeated until the browser agrees", async () => {
    localStorage.setItem("waiter.sound", "on");
    chime.unlockChime.mockResolvedValueOnce(false).mockResolvedValue(true);
    renderWaiter(<p>screen</p>);
    await settle();
    expect(screen.getByRole("button", { name: "Sesli uyarı" })).toHaveAttribute("aria-pressed", "true");
    expect(chime.unlockChime).not.toHaveBeenCalled();

    // A finger on a touch screen only counts once it is lifted, which is a click; pressing down alone does nothing.
    fireEvent.pointerDown(document.body);
    expect(chime.unlockChime).not.toHaveBeenCalled();

    fireEvent.click(document.body);
    await settle();
    expect(chime.unlockChime).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document.body, { key: "a" });
    await settle();
    expect(chime.unlockChime).toHaveBeenCalledTimes(2);

    // The browser said yes, so nothing is asked again.
    fireEvent.click(document.body);
    await settle();
    expect(chime.unlockChime).toHaveBeenCalledTimes(2);

    api.listOpenCalls.mockResolvedValue([aCall(), aCall({ id: "c2" })]);
    await nextRound();
    expect(chime.playChime).toHaveBeenCalledOnce();
  });

  it("name a table the board does not know", async () => {
    renderWaiter(<p>screen</p>);
    await settle();
    api.listOpenCalls.mockResolvedValue([aCall(), aCall({ id: "c2", tableId: "elsewhere" })]);
    await nextRound();
    expect(within(region()).getByText("Bilinmeyen masa · Garson çağrısı")).toBeInTheDocument();
  });
});
