import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/lib/api";
import { aCall, aFreeTable, anOrder, aPage, aTable, ids } from "../testing/fixtures";
import { renderWaiter } from "../testing/render-waiter";

const role = vi.hoisted(() => ({ current: "WAITER" as string | null }));
vi.mock("@/features/auth", () => ({ useStaffRole: () => role.current }));
vi.mock("next/navigation", () => ({ usePathname: () => "/admin/waiter" }));
const api = vi.hoisted(() => ({
  listAllTables: vi.fn(),
  listOpenCalls: vi.fn(),
  listAwaitingDelivery: vi.fn(),
  readTable: vi.fn(),
  listTableOrders: vi.fn(),
  claimCall: vi.fn(),
  resolveCall: vi.fn(),
  closeTable: vi.fn(),
  markTableCleaned: vi.fn(),
  readTableCommand: vi.fn(),
  serveOrder: vi.fn(),
  readServeCommand: vi.fn(),
  readOrder: vi.fn(),
}));
vi.mock("../api/waiter-api", () => api);

import { WaiterTablesScreen } from "./tables-screen";

const busy = aTable();
const paying = aTable({ id: "t-pay", tableNumber: "3", billRequested: true, session: { ...aTable().session!, id: "s-pay" } });
const cleaning = aTable({ id: "t-clean", tableNumber: "5", operationalStatus: "CLEANING", session: null, version: 9 });
const free = aFreeTable({ id: "t-free", tableNumber: "A1" });

beforeEach(() => {
  role.current = "WAITER";
  for (const mock of Object.values(api)) mock.mockReset();
  api.listAllTables.mockResolvedValue([busy, paying, cleaning, free]);
  api.listOpenCalls.mockResolvedValue([aCall({ tableId: "t-pay", tableSessionId: "s-pay", type: "BILL" })]);
  api.listAwaitingDelivery.mockResolvedValue([anOrder()]);
  api.readTable.mockImplementation(async (tableId: string) => ({
    table: [busy, paying, cleaning, free].find(({ id }) => id === tableId),
    openServiceRequests: tableId === ids.table ? [{ ...aCall(), message: "Su lütfen <b>" }] : [],
  }));
  api.listTableOrders.mockResolvedValue(aPage([anOrder()]));
});

const card = (name: RegExp) => screen.getByRole("button", { name });

describe("WaiterTablesScreen", () => {
  it("shows only a note to anyone who is not a waiter, and asks the service nothing", () => {
    role.current = "ADMIN";
    renderWaiter(<WaiterTablesScreen />);
    expect(screen.getByText(/Bu bölüm garsonlar içindir/)).toBeInTheDocument();
    expect(api.listAllTables).not.toHaveBeenCalled();
  });

  it("shows each table with its most urgent state and the counts of the filters", async () => {
    renderWaiter(<WaiterTablesScreen />);

    expect(await screen.findByRole("button", { name: /^Masa 12.*1 hazır · \d+ dk bekliyor/ })).toBeInTheDocument();
    expect(card(/^Masa 3.*Hesap istedi · \d+ dk/)).toBeInTheDocument();
    expect(card(/^Masa 5.*Temizlik bekliyor/)).toBeInTheDocument();
    expect(card(/^A1.*Boş/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tümü 4" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /^1 Bekleyen çağrı en eskisi \d+ dk/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^1 Boş masa/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Çağrılar/ })).toHaveTextContent("1");
    expect(screen.getByRole("link", { name: /Servis kuyruğu/ })).toHaveTextContent("1");
  });

  it("narrows the tables to a filter and offers the way back", async () => {
    renderWaiter(<WaiterTablesScreen />);
    await screen.findByRole("button", { name: /Masa 12/ });

    const cleaningTile = screen.getByRole("button", { name: /Temizlik bekleyen/ });
    fireEvent.click(cleaningTile);
    expect(cleaningTile).toHaveAttribute("aria-pressed", "true");
    expect(card(/^Masa 5/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Masa 12/ })).not.toBeInTheDocument();
    // The same tile again shows every table.
    fireEvent.click(cleaningTile);
    expect(card(/^Masa 12/)).toBeInTheDocument();
    fireEvent.click(cleaningTile);

    api.listAllTables.mockResolvedValue([busy]);
    fireEvent.click(screen.getByRole("button", { name: "Şimdi yenile" }));
    expect(await screen.findByText("Bu filtreye uyan masa yok.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tüm masaları göster" }));
    expect(card(/Masa 12/)).toBeInTheDocument();
  });

  it("says when the tables could not be read", async () => {
    api.listAllTables.mockRejectedValue(new ApiError(503, undefined, { code: "DEPENDENCY_UNAVAILABLE" }));
    renderWaiter(<WaiterTablesScreen />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Bağlı bir servis şu anda yanıt vermiyor");
  });

  describe("one table", () => {
    const open = async (name: RegExp) => {
      renderWaiter(<WaiterTablesScreen />);
      fireEvent.click(await screen.findByRole("button", { name }));
      return screen.findByRole("dialog", { name: /Masa|A1/ });
    };

    it("shows its facts, its open calls as text and the orders of the session", async () => {
      const sheet = await open(/Masa 12/);

      expect(await within(sheet).findByText("“Su lütfen <b>”")).toBeInTheDocument();
      expect(within(sheet).getByText("Garson çağrısı")).toBeInTheDocument();
      expect(within(sheet).getByRole("article", { name: "Sipariş A-1042" })).toBeInTheDocument();
      expect(within(sheet).getByText("QR taraması")).toBeInTheDocument();
      expect(api.readTable).toHaveBeenCalledWith(ids.table);
      expect(api.listTableOrders).toHaveBeenCalledWith(ids.table, { size: 50 });
    });

    it("claims a call and serves a ready order", async () => {
      api.claimCall.mockResolvedValue(aCall({ status: "CLAIMED" }));
      api.serveOrder.mockResolvedValue({ status: "CONFIRMED" });
      const sheet = await open(/Masa 12/);

      fireEvent.click(await within(sheet).findByRole("button", { name: "Üstlen" }));
      await waitFor(() => expect(api.claimCall).toHaveBeenCalledWith(ids.call, 0, expect.any(String)));

      fireEvent.click(within(sheet).getByRole("button", { name: "Servis edildi" }));
      await waitFor(() =>
        expect(api.serveOrder).toHaveBeenCalledWith(ids.order, { tableSessionId: ids.session, expectedVersion: 4 }, expect.any(String)),
      );
    });

    it("asks before closing and shows why QR refused", async () => {
      api.closeTable.mockRejectedValue(
        new ApiError(409, undefined, { code: "CLOSURE_BLOCKED", blockers: ["ORDER_AWAITING_SERVICE", "SOMETHING_NEW"] }),
      );
      const sheet = await open(/Masa 12/);

      fireEvent.click(await within(sheet).findByRole("button", { name: "Masayı kapat" }));
      const confirm = await screen.findByRole("dialog", { name: "Masa 12 kapatılsın mı?" });
      fireEvent.change(within(confirm).getByLabelText("Not (isteğe bağlı)"), { target: { value: "Müşteri gitti" } });
      fireEvent.click(within(confirm).getByRole("button", { name: "Masayı kapat" }));

      const alert = await within(confirm).findByRole("alert");
      expect(alert).toHaveTextContent("Masa şu anda kapatılamaz");
      expect(alert).toHaveTextContent("Hazır ama henüz servis edilmemiş bir sipariş var.");
      expect(alert).toHaveTextContent("Masa servisi başka bir neden bildirdi.");
      expect(api.closeTable).toHaveBeenCalledWith(
        ids.table,
        ids.session,
        { expectedVersion: 3, reason: "Müşteri gitti" },
        expect.any(String),
      );
    });

    it("refuses a note of more than one line before sending it", async () => {
      const sheet = await open(/Masa 12/);
      fireEvent.click(await within(sheet).findByRole("button", { name: "Masayı kapat" }));
      const confirm = await screen.findByRole("dialog", { name: /kapatılsın mı/ });

      fireEvent.change(within(confirm).getByLabelText("Not (isteğe bağlı)"), { target: { value: "a\tb" } });
      expect(within(confirm).getByText("Not tek satır olmalı.")).toBeInTheDocument();
      fireEvent.click(within(confirm).getByRole("button", { name: "Masayı kapat" }));
      expect(api.closeTable).not.toHaveBeenCalled();

      fireEvent.click(within(confirm).getByRole("button", { name: "Vazgeç" }));
      await waitFor(() => expect(screen.queryByRole("dialog", { name: /kapatılsın mı/ })).not.toBeInTheDocument());
    });

    it("marks a closed table clean with the table version", async () => {
      api.markTableCleaned.mockResolvedValue({ type: "CLEAN", status: "COMPLETED", cleaning: { readyForNewCustomer: true } });
      api.listTableOrders.mockResolvedValue(aPage([]));
      const sheet = await open(/Masa 5/);

      fireEvent.click(await within(sheet).findByRole("button", { name: "Temizlendi" }));
      await waitFor(() => expect(api.markTableCleaned).toHaveBeenCalledWith("t-clean", 9, expect.any(String)));
      expect(within(sheet).getByText("Masada açık oturum yok.")).toBeInTheDocument();
    });

    it("asks for the result of a command instead of sending another one", async () => {
      const waiting = aTable({ pendingCommand: { commandId: ids.command, type: "CLOSE", status: "UNKNOWN", requestedAt: "" } });
      api.listAllTables.mockResolvedValue([waiting]);
      api.readTable.mockResolvedValue({ table: waiting, openServiceRequests: [] });
      api.readTableCommand.mockResolvedValue({ type: "CLOSE", status: "COMPLETED", closure: { endedGuestSessions: 2 } });
      const sheet = await open(/Masa 12/);

      expect(await within(sheet).findByText(/kapanmış da olabilir/)).toBeInTheDocument();
      expect(within(sheet).queryByRole("button", { name: "Masayı kapat" })).not.toBeInTheDocument();
      fireEvent.click(within(sheet).getByRole("button", { name: "Sonucu sorgula" }));
      await waitFor(() => expect(api.readTableCommand).toHaveBeenCalledWith(ids.table, ids.command));
    });

    it("closes with Escape and with its close button", async () => {
      const sheet = await open(/Masa 12/);
      fireEvent.keyDown(sheet, { key: "Escape" });
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

      fireEvent.click(card(/Masa 12/));
      const again = await screen.findByRole("dialog", { name: /Masa 12/ });
      fireEvent.click(within(again).getByRole("button", { name: "Masa ayrıntısını kapat" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    });

    it("explains when the table cannot be read", async () => {
      api.readTable.mockRejectedValue(new ApiError(404, undefined, { code: "TABLE_NOT_FOUND" }));
      const sheet = await open(/Masa 12/);
      expect(await within(sheet).findByRole("alert")).toHaveTextContent("Masa bulunamadı.");
    });
  });
});
