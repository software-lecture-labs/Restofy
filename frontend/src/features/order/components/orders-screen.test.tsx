import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@test/render-with-intl";
import { orderSummary } from "@test/order-fixtures";
import { ApiError } from "@/shared/lib/api";

const api = vi.hoisted(() => ({ listOrders: vi.fn() }));

vi.mock("../api/order-api", () => api);
vi.mock("./customer-shell", () => ({ CustomerShell: ({ children }: { children: ReactNode }) => <div>{children}</div> }));

import { OrdersScreen } from "./orders-screen";

const page = (items: unknown[] = [orderSummary()]) => ({ items, page: 0, limit: 20, totalItems: items.length, totalPages: 1, view: "active" });

function renderOrders() {
  return renderWithIntl(<OrdersScreen />, { timeZone: "Europe/Istanbul" });
}

beforeEach(() => {
  vi.clearAllMocks();
  api.listOrders.mockResolvedValue(page());
});

afterEach(() => {
  vi.useRealTimers();
});

describe("OrdersScreen", () => {
  it("lists the active orders with status, size, amount and a link to each", async () => {
    renderOrders();

    const link = await screen.findByRole("link", { name: "ORD-000007 siparişinin ayrıntıları" });
    expect(link).toHaveAttribute("href", "/table/orders/11111111-1111-4111-8111-111111111111");
    expect(within(link).getByText("Hazırlanıyor")).toBeInTheDocument();
    expect(within(link).getByText("2 ürün")).toBeInTheDocument();
    expect(within(link).getByText(/26,00/)).toBeInTheDocument();
    expect(api.listOrders).toHaveBeenCalledWith("active");
  });

  it("shows no amount when the service leaves it out of the view", async () => {
    api.listOrders.mockResolvedValue(page([orderSummary({ grossMinor: undefined, currency: undefined })]));
    renderOrders();

    const link = await screen.findByRole("link", { name: /ORD-000007/ });
    expect(within(link).queryByText(/₺/)).not.toBeInTheDocument();
  });

  it("asks for the other groups when the customer switches", async () => {
    renderOrders();
    await screen.findByRole("link", { name: /ORD-000007/ });

    const views = within(screen.getByRole("group", { name: "Sipariş listesi" }));
    fireEvent.click(views.getByRole("button", { name: "Tamamlanan" }));
    await waitFor(() => expect(api.listOrders).toHaveBeenLastCalledWith("completed"));
    expect(screen.getByRole("button", { name: "Tamamlanan" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "İptal edilen" }));
    await waitFor(() => expect(api.listOrders).toHaveBeenLastCalledWith("cancelled"));
  });

  it("does not show the previous group's orders while the next one loads", async () => {
    renderOrders();
    await screen.findByRole("link", { name: /ORD-000007/ });
    api.listOrders.mockReturnValue(new Promise(() => undefined));

    fireEvent.click(screen.getByRole("button", { name: "Tamamlanan" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Siparişlerin yükleniyor…");
    expect(screen.queryByRole("link", { name: /ORD-000007/ })).not.toBeInTheDocument();
  });

  it("says what is missing per group, and offers the menu only for active orders", async () => {
    api.listOrders.mockResolvedValue(page([]));
    renderOrders();

    expect(await screen.findByText("Şu an aktif siparişin yok.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Menüye git" })).toHaveAttribute("href", "/menu");

    fireEvent.click(screen.getByRole("button", { name: "Tamamlanan" }));
    expect(await screen.findByText("Tamamlanmış siparişin yok.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Menüye git" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "İptal edilen" }));
    expect(await screen.findByText("İptal edilmiş siparişin yok.")).toBeInTheDocument();
  });

  it("explains a failure and tries again on request", async () => {
    api.listOrders.mockRejectedValueOnce(new ApiError(503, { code: "DEPENDENCY_UNAVAILABLE" })).mockResolvedValue(page());
    renderOrders();

    expect(await screen.findByText(/Sipariş sistemi şu an yanıt vermiyor/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tekrar dene" }));

    expect(await screen.findByRole("link", { name: /ORD-000007/ })).toBeInTheDocument();
  });

  it("shows the session-ended screen instead of an order list when the guest session is gone", async () => {
    api.listOrders.mockRejectedValue(new ApiError(401));
    renderOrders();

    expect(await screen.findByText("Masa oturumun sona erdi")).toBeInTheDocument();
  });
});

describe("OrdersScreen — keeping active orders fresh", () => {
  it("reads the active list again every ten seconds and shows a changed status", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderOrders();
    expect(await screen.findByText("Hazırlanıyor")).toBeInTheDocument();
    api.listOrders.mockResolvedValue(page([orderSummary({ fulfillmentStatus: "READY" })]));

    await act(() => vi.advanceTimersByTimeAsync(10_000));

    expect(await screen.findByText("Hazır")).toBeInTheDocument();
    expect(api.listOrders).toHaveBeenCalledTimes(2);
  });

  it("keeps the list on screen when one refresh fails", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderOrders();
    await screen.findByText("Hazırlanıyor");
    api.listOrders.mockRejectedValue(new ApiError(0));

    await act(() => vi.advanceTimersByTimeAsync(10_000));

    expect(api.listOrders).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Hazırlanıyor")).toBeInTheDocument();
    expect(screen.queryByText(/Sunucuya ulaşılamıyor/)).not.toBeInTheDocument();
  });

  it("does not poll finished orders", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderOrders();
    await screen.findByText("Hazırlanıyor");
    fireEvent.click(screen.getByRole("button", { name: "Tamamlanan" }));
    await waitFor(() => expect(api.listOrders).toHaveBeenLastCalledWith("completed"));
    const calls = api.listOrders.mock.calls.length;

    await act(() => vi.advanceTimersByTimeAsync(30_000));

    expect(api.listOrders).toHaveBeenCalledTimes(calls);
  });
});
