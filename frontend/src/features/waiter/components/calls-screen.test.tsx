import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/lib/api";
import { aCall, aPage, aTable, ids } from "../testing/fixtures";
import { renderWaiter } from "../testing/render-waiter";

vi.mock("@/features/auth", () => ({ useStaffRole: () => "WAITER" }));
vi.mock("next/navigation", () => ({ usePathname: () => "/admin/waiter/calls" }));
const api = vi.hoisted(() => ({
  listAllTables: vi.fn(),
  listOpenCalls: vi.fn(),
  listAwaitingDelivery: vi.fn(),
  listCalls: vi.fn(),
  claimCall: vi.fn(),
  resolveCall: vi.fn(),
}));
vi.mock("../api/waiter-api", () => api);

import { WaiterCallsScreen } from "./calls-screen";

const claimed = aCall({
  id: "c2",
  type: "HELP",
  status: "CLAIMED",
  claimedAt: "2026-12-02T09:25:00Z",
  version: 1,
  message: "Mama sandalyesi",
  notification: {
    eventId: "e",
    callVersion: 1,
    status: "DEAD",
    attemptCount: 24,
    lastErrorCode: "UNAVAILABLE",
    lastAttemptAt: null,
    deliveredAt: null,
  },
});

beforeEach(() => {
  for (const mock of Object.values(api)) mock.mockReset();
  api.listAllTables.mockResolvedValue([aTable()]);
  api.listOpenCalls.mockResolvedValue([aCall(), claimed, aCall({ id: "c3", tableId: "gone" })]);
  api.listAwaitingDelivery.mockResolvedValue([]);
  api.listCalls.mockResolvedValue(aPage([]));
});

describe("WaiterCallsScreen", () => {
  it("lists the waiting calls with their table and lets a waiter take or resolve them", async () => {
    api.claimCall.mockResolvedValue(aCall({ status: "CLAIMED" }));
    api.resolveCall.mockResolvedValue({ ...claimed, status: "RESOLVED" });
    renderWaiter(<WaiterCallsScreen />);

    const open = await screen.findByRole("article", { name: "Masa 12, Garson çağrısı" });
    const taken = screen.getByRole("article", { name: "Masa 12, Yardım" });
    expect(screen.getByRole("article", { name: "Bilinmeyen masa, Garson çağrısı" })).toBeInTheDocument();
    expect(within(taken).getByText("Mama sandalyesi")).toBeInTheDocument();
    expect(within(taken).getByText(/bildirimi teslim edilemedi/)).toBeInTheDocument();
    expect(within(taken).queryByRole("button", { name: "Üstlen" })).not.toBeInTheDocument();

    fireEvent.click(within(open).getByRole("button", { name: "Üstlen" }));
    await waitFor(() => expect(api.claimCall).toHaveBeenCalledWith(ids.call, 0, expect.any(String)));
    fireEvent.click(within(taken).getByRole("button", { name: "Çözüldü" }));
    await waitFor(() => expect(api.resolveCall).toHaveBeenCalledWith("c2", 1, expect.any(String)));
    expect(await screen.findByText("Masa 12 çağrısı çözüldü.")).toBeInTheDocument();
  });

  it("says when no call waits", async () => {
    api.listOpenCalls.mockResolvedValue([]);
    renderWaiter(<WaiterCallsScreen />);
    expect(await screen.findByText("Bekleyen çağrı yok.")).toBeInTheDocument();
  });

  describe("history", () => {
    const showHistory = async () => {
      renderWaiter(<WaiterCallsScreen />);
      fireEvent.click(await screen.findByRole("button", { name: "Geçmiş" }));
    };
    const lastQuery = () => api.listCalls.mock.calls.at(-1)?.[0];

    it("reads the calls of today that are over, newest first", async () => {
      await showHistory();
      await waitFor(() => expect(api.listCalls).toHaveBeenCalled());
      expect(lastQuery()).toMatchObject({
        status: ["RESOLVED", "CANCELLED"],
        sort: "CREATED_DESC",
        page: 0,
        size: 20,
        createdFrom: expect.stringMatching(/T/),
      });
      expect(lastQuery().type).toBeUndefined();
      expect(await screen.findByText("Bu filtrelere uyan çağrı yok.")).toBeInTheDocument();
    });

    it("narrows by outcome, type, time and table", async () => {
      await showHistory();
      fireEvent.click(await screen.findByRole("button", { name: "İptal" }));
      fireEvent.click(screen.getByRole("button", { name: "Hesap" }));
      fireEvent.click(within(screen.getByRole("group", { name: "Zaman" })).getByRole("button", { name: "Tümü" }));
      fireEvent.change(screen.getByLabelText("Masa"), { target: { value: ids.table } });

      await waitFor(() =>
        expect(lastQuery()).toMatchObject({ status: ["CANCELLED"], type: ["BILL"], tableId: ids.table, createdFrom: undefined }),
      );

      fireEvent.click(screen.getByRole("button", { name: "Hesap" }));
      await waitFor(() => expect(lastQuery().type).toBeUndefined());
    });

    it("shows how each call ended and turns the pages", async () => {
      api.listCalls.mockResolvedValue(
        aPage(
          [
            aCall({ status: "RESOLVED", resolvedAt: "2026-12-02T09:23:00Z", claimedAt: "2026-12-02T09:21:00Z" }),
            aCall({ id: "x", status: "CANCELLED", cancelledAt: "2026-12-02T09:40:00Z", closureReason: "TABLE_SESSION_CLOSED" }),
          ],
          { totalPages: 2, totalElements: 22 },
        ),
      );
      await showHistory();

      expect(await screen.findByText("Çözüldü")).toBeInTheDocument();
      expect(screen.getByText("Masa kapanınca sona erdi")).toBeInTheDocument();
      expect(screen.getByText(/3 dk sürdü/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Sayfa 2" }));
      await waitFor(() => expect(lastQuery().page).toBe(1));
    });

    it("says why the history could not be read and tries again", async () => {
      api.listCalls.mockRejectedValueOnce(new ApiError(429, { retryAfterSeconds: 30, code: "RATE_LIMITED" }));
      await showHistory();

      expect(await screen.findByText(/30 saniye sonra tekrar deneyin/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Tekrar dene" }));
      expect(await screen.findByText("Bu filtrelere uyan çağrı yok.")).toBeInTheDocument();
    });
  });
});
