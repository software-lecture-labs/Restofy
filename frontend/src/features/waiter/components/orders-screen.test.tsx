import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/lib/api";
import { anOrder, aPage, aTable, ids } from "../testing/fixtures";
import { renderWaiter } from "../testing/render-waiter";

vi.mock("@/features/auth", () => ({ useStaffRole: () => "WAITER" }));
vi.mock("next/navigation", () => ({ usePathname: () => "/admin/waiter/orders" }));
const api = vi.hoisted(() => ({
  listAllTables: vi.fn(),
  listOpenCalls: vi.fn(),
  listAwaitingDelivery: vi.fn(),
  listOrders: vi.fn(),
  readOrder: vi.fn(),
  serveOrder: vi.fn(),
  readServeCommand: vi.fn(),
}));
vi.mock("../api/waiter-api", () => api);

import { WaiterOrdersScreen } from "./orders-screen";
import { WaiterQueueScreen } from "./queue-screen";

const cancelled = anOrder({
  id: "o-cancel",
  orderNumber: "A-1039",
  businessStatus: "CANCELLED",
  preparation: { status: "CANCELLED", startedAt: null, readyAt: null, asOf: null },
  payableTotal: 0,
  cancelledGrossTotal: 150,
  cancellationsKnown: true,
  cancellations: [
    {
      id: "k1",
      source: "CUSTOMER",
      status: "APPROVED",
      reasonCodes: ["CHANGED_MIND", "NEW_CODE"],
      reasonText: "Gitmesi gerekti",
      requestedAt: null,
      decidedAt: null,
      items: [{ orderItemId: "item-1", quantity: 2 }],
    },
  ],
});
const uncertain = anOrder({
  id: "o-unknown",
  orderNumber: "A-1050",
  serveCommand: { commandId: ids.command, status: "UNKNOWN", requestedAt: "2026-12-02T09:30:00Z" },
});

beforeEach(() => {
  for (const mock of Object.values(api)) mock.mockReset();
  api.listAllTables.mockResolvedValue([aTable()]);
  api.listOpenCalls.mockResolvedValue([]);
  api.listAwaitingDelivery.mockResolvedValue([anOrder(), uncertain]);
  api.listOrders.mockResolvedValue(aPage([anOrder(), cancelled]));
  api.readOrder.mockResolvedValue(cancelled);
});

const lastQuery = () => api.listOrders.mock.calls.at(-1)?.[0];

describe("WaiterQueueScreen", () => {
  it("lists the ready orders with their table and serves one", async () => {
    api.serveOrder.mockResolvedValue({ status: "CONFIRMED" });
    renderWaiter(<WaiterQueueScreen />);

    const ready = await screen.findByRole("article", { name: "Sipariş A-1042" });
    expect(within(ready).getByRole("heading")).toHaveTextContent("Masa 12 · #A-1042");
    fireEvent.click(within(ready).getByRole("button", { name: "Servis edildi" }));
    await waitFor(() => expect(api.serveOrder).toHaveBeenCalled());
    expect(await screen.findByText("Sipariş A-1042 servis edildi.")).toBeInTheDocument();
  });

  it("asks for the result of an uncertain serve instead of offering to serve again", async () => {
    api.readServeCommand.mockResolvedValue({ status: "CONFIRMED", reconciliation: null });
    renderWaiter(<WaiterQueueScreen />);

    const card = await screen.findByRole("article", { name: "Sipariş A-1050" });
    expect(within(card).queryByRole("button", { name: "Servis edildi" })).not.toBeInTheDocument();
    expect(within(card).getByText(/servis edilmiş de olabilir/)).toBeInTheDocument();
    fireEvent.click(within(card).getByRole("button", { name: "Sonucu sorgula" }));
    await waitFor(() => expect(api.readServeCommand).toHaveBeenCalledWith("o-unknown", ids.command));
  });

  it("says when nothing waits to be served", async () => {
    api.listAwaitingDelivery.mockResolvedValue([]);
    renderWaiter(<WaiterQueueScreen />);
    expect(await screen.findByText(/Servis bekleyen sipariş yok/)).toBeInTheDocument();
  });
});

describe("WaiterOrdersScreen", () => {
  it("reads the active orders of the live sessions first", async () => {
    renderWaiter(<WaiterOrdersScreen />);

    await waitFor(() => expect(api.listOrders).toHaveBeenCalled());
    expect(lastQuery()).toEqual({ view: "ACTIVE", tableId: undefined, sessionScope: "CURRENT", page: 0, size: 20 });
    const table = await screen.findByRole("table", { name: "Siparişler" });
    expect(within(table).getByRole("rowheader", { name: "#A-1042" })).toBeInTheDocument();
    expect(within(table).getByText("İptal edildi")).toBeInTheDocument();
  });

  it("changes the view, the table and the sessions", async () => {
    renderWaiter(<WaiterOrdersScreen />);
    await screen.findByRole("table");

    fireEvent.click(screen.getByRole("button", { name: "İptal" }));
    fireEvent.change(screen.getByLabelText("Masa"), { target: { value: ids.table } });
    fireEvent.click(screen.getByRole("button", { name: "Geçmiş dahil" }));
    await waitFor(() =>
      expect(lastQuery()).toEqual({ view: "CANCELLED", tableId: ids.table, sessionScope: "ALL", page: 0, size: 20 }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Tümü" }));
    await waitFor(() => expect(lastQuery().view).toBeUndefined());
  });

  it("opens an order with its cancellation and the reasons Order recorded", async () => {
    renderWaiter(<WaiterOrdersScreen />);
    const table = await screen.findByRole("table");
    fireEvent.click(within(table).getAllByRole("button", { name: "Ayrıntı" })[1]);

    const dialog = await screen.findByRole("dialog", { name: "Sipariş #A-1039" });
    expect(api.readOrder).toHaveBeenCalledWith("o-cancel");
    expect(within(dialog).getByText("İptal onaylandı · müşteri")).toBeInTheDocument();
    expect(within(dialog).getByText("Müşteri vazgeçti, Başka bir neden")).toBeInTheDocument();
    expect(within(dialog).getByText("“Gitmesi gerekti”")).toBeInTheDocument();
    expect(within(dialog).getByText("2× Izgara Köfte", { selector: "p" })).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Kapat" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("offers to read an order again when it could not be opened", async () => {
    api.readOrder.mockRejectedValueOnce(new ApiError(404, undefined, { code: "ORDER_NOT_FOUND" }));
    renderWaiter(<WaiterOrdersScreen />);
    const table = await screen.findByRole("table");
    fireEvent.click(within(table).getAllByRole("button", { name: "Ayrıntı" })[0]);

    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("Sipariş bulunamadı.")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Tekrar dene" }));
    expect(await within(dialog).findByText("İptaller")).toBeInTheDocument();
  });

  it("says when no order matches and when the list could not be read", async () => {
    api.listOrders.mockResolvedValueOnce(aPage([])).mockRejectedValueOnce(new ApiError(0));
    renderWaiter(<WaiterOrdersScreen />);
    expect(await screen.findByText("Bu filtrelere uyan sipariş yok.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Aktif" }));
    fireEvent.click(screen.getByRole("button", { name: "İptal" }));
    expect(await screen.findByText(/Sunucuya ulaşılamadı/)).toBeInTheDocument();
  });
});
