import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@test/render-with-intl";
import { cancellation, orderDetail, orderItem } from "@test/order-fixtures";
import { ApiError } from "@/shared/lib/api";

const api = vi.hoisted(() => ({
  getOrder: vi.fn(),
  getOrderHistory: vi.fn(),
  getCancellations: vi.fn(),
  cancelOrder: vi.fn(),
}));

vi.mock("../api/order-api", () => api);
vi.mock("./customer-shell", () => ({ CustomerShell: ({ children }: { children: ReactNode }) => <div>{children}</div> }));

import { OrderDetailScreen } from "./order-detail-screen";

const ID = "11111111-1111-4111-8111-111111111111";
const plain = (text: string | null) => (text ?? "").replace(/\s/g, " ");

const history = {
  orderId: ID,
  entries: [
    { axis: "FULFILLMENT", fromStatus: null, toStatus: "RECEIVED", actorType: "GUEST", actorRole: null, source: "API", reason: null, occurredAt: "2026-12-01T10:00:00Z" },
    { axis: "FULFILLMENT", fromStatus: "RECEIVED", toStatus: "PREPARING", actorType: "SERVICE", actorRole: "KITCHEN", source: "EVENT", reason: "mutfak aldı", occurredAt: "2026-12-01T10:02:00Z" },
    { axis: "PAYMENT", fromStatus: null, toStatus: "NOT_REQUESTED", actorType: "SYSTEM", actorRole: null, source: null, reason: null, occurredAt: "2026-12-01T10:00:00Z" },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  api.getOrder.mockResolvedValue(orderDetail());
  api.getOrderHistory.mockResolvedValue(history);
  api.getCancellations.mockResolvedValue({ orderId: ID, cancellations: [] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("OrderDetailScreen", () => {
  it("shows the status in words, what was ordered and the amounts", async () => {
    api.getOrder.mockResolvedValue(
      orderDetail({
        fulfillmentStatus: "PREPARING",
        note: "kapıya yakın",
        items: [
          orderItem({
            removedIngredients: [{ ingredientId: "i", name: "Soğan" }],
            extras: [{ ingredientId: "e", name: "Peynir", quantity: 2 }],
            note: "iyi pişmiş",
            cancelledQuantity: 1,
            remainingQuantity: 1,
          }),
        ],
      }),
    );
    renderWithIntl(<OrderDetailScreen orderId={ID} />);

    expect(await screen.findByRole("heading", { name: "Sipariş ORD-000007" })).toBeInTheDocument();
    const status = screen.getByRole("region", { name: "Sipariş durumu" });
    expect(within(status).getByText("Hazırlanıyor")).toBeInTheDocument();
    expect(within(status).getByText("Ödeme henüz alınmadı")).toBeInTheDocument();
    expect(within(status).getByText("Siparişin mutfakta hazırlanıyor.")).toBeInTheDocument();
    expect(screen.getByText("Izgara Köfte")).toBeInTheDocument();
    expect(screen.getByText("2 adet")).toBeInTheDocument();
    expect(screen.getByText("1 adet iptal edildi")).toBeInTheDocument();
    expect(screen.getByText("Çıkarılan: Soğan")).toBeInTheDocument();
    expect(screen.getByText("Eklenen: 2 × Peynir")).toBeInTheDocument();
    expect(screen.getByText("Not: iyi pişmiş")).toBeInTheDocument();
    expect(screen.getByText("Sipariş notu: kapıya yakın")).toBeInTheDocument();
    const amounts = screen.getByRole("region", { name: "Tutarlar" });
    expect(plain(within(amounts).getByText("Sipariş tutarı").nextSibling?.textContent ?? "")).toBe("₺26,00");
    expect(plain(within(amounts).getByText("Ödenecek tutar").nextSibling?.textContent ?? "")).toBe("₺26,00");
    expect(within(amounts).queryByText("İptal edilen")).not.toBeInTheDocument();
  });

  it("shows what cancellations took off the amount", async () => {
    api.getOrder.mockResolvedValue(orderDetail({ cancelledGrossMinor: 1300, activeGrossMinor: 1300, currentDueMinor: 1300 }));
    renderWithIntl(<OrderDetailScreen orderId={ID} />);

    const amounts = await screen.findByRole("region", { name: "Tutarlar" });
    expect(plain(within(amounts).getByText("İptal edilen").nextSibling?.textContent ?? "")).toBe("₺13,00");
    expect(plain(within(amounts).getByText("Güncel tutar").nextSibling?.textContent ?? "")).toBe("₺13,00");
  });

  it("leaves out money and payment when the service does not send them", async () => {
    api.getOrder.mockResolvedValue(
      orderDetail({ paymentStatus: undefined, currency: undefined, amounts: undefined, currentDueMinor: undefined, items: [orderItem({ lineGrossMinor: undefined })] }),
    );
    renderWithIntl(<OrderDetailScreen orderId={ID} />);

    await screen.findByRole("heading", { name: "Sipariş ORD-000007" });
    expect(screen.queryByRole("region", { name: "Tutarlar" })).not.toBeInTheDocument();
    expect(screen.queryByText("Ödeme henüz alınmadı")).not.toBeInTheDocument();
  });

  it("shows when the order was served", async () => {
    api.getOrder.mockResolvedValue(orderDetail({ fulfillmentStatus: "SERVED", servedAt: "2026-12-01T10:20:00Z" }));
    renderWithIntl(<OrderDetailScreen orderId={ID} />);

    expect(await screen.findByText(/Servis zamanı:/)).toBeInTheDocument();
    expect(screen.getByText("Siparişin masana servis edildi.")).toBeInTheDocument();
  });

  it("lists the status history, oldest first, with the reason when there is one", async () => {
    renderWithIntl(<OrderDetailScreen orderId={ID} />);

    const heading = await screen.findByRole("heading", { name: "Durum geçmişi" });
    const entries = within(heading.parentElement as HTMLElement).getAllByRole("listitem");
    expect(entries.map((entry) => entry.querySelector("span")?.textContent)).toEqual([
      "Sipariş: Alındı",
      "Sipariş: Hazırlanıyor",
      "Ödeme: Ödeme henüz alınmadı",
    ]);
    expect(screen.getByText("Gerekçe: mutfak aldı")).toBeInTheDocument();
  });

  it("shows the cancellation requests and what is still waiting", async () => {
    api.getCancellations.mockResolvedValue({
      orderId: ID,
      cancellations: [
        cancellation({ cancellationId: "c1", status: "REQUESTED", scope: "PARTIAL", reasonPending: true }),
        cancellation({ cancellationId: "c2", status: "REJECTED" }),
      ],
    });
    renderWithIntl(<OrderDetailScreen orderId={ID} />);

    const heading = await screen.findByRole("heading", { name: "İptal talepleri" });
    const section = heading.parentElement as HTMLElement;
    expect(within(section).getByText(/Bazı ürünler için · İptal talebin mutfağa iletildi/)).toBeInTheDocument();
    expect(within(section).getByText(/İptal gerekçesi henüz girilmedi/)).toBeInTheDocument();
    expect(within(section).getByText(/Tüm sipariş için · İptal talebi kabul edilmedi/)).toBeInTheDocument();
  });

  it("keeps the order on screen when only the history cannot be read", async () => {
    api.getOrderHistory.mockRejectedValue(new ApiError(503));
    renderWithIntl(<OrderDetailScreen orderId={ID} />);

    expect(await screen.findByRole("heading", { name: "Sipariş ORD-000007" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Durum geçmişi" })).not.toBeInTheDocument();
  });

  it("explains an order that cannot be found, and reads again on request", async () => {
    api.getOrder.mockRejectedValueOnce(new ApiError(404, "ORDER_NOT_FOUND")).mockResolvedValue(orderDetail());
    renderWithIntl(<OrderDetailScreen orderId={ID} />);

    expect(await screen.findByText("Aradığın kayıt bulunamadı.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tekrar dene" }));

    expect(await screen.findByRole("heading", { name: "Sipariş ORD-000007" })).toBeInTheDocument();
  });

  it("shows the session-ended screen when the guest session is gone", async () => {
    api.getOrder.mockRejectedValue(new ApiError(401));
    renderWithIntl(<OrderDetailScreen orderId={ID} />);

    expect(await screen.findByText("Masa oturumun sona erdi")).toBeInTheDocument();
  });

  it("links back to the order list", async () => {
    renderWithIntl(<OrderDetailScreen orderId={ID} />);

    expect(await screen.findByRole("link", { name: /Siparişlerime dön/ })).toHaveAttribute("href", "/table/orders");
  });

  it("reads the order again after a cancellation went through", async () => {
    api.cancelOrder.mockResolvedValue(cancellation());
    renderWithIntl(<OrderDetailScreen orderId={ID} />);
    await screen.findByRole("heading", { name: "Sipariş ORD-000007" });
    api.getOrder.mockResolvedValue(orderDetail({ fulfillmentStatus: "CANCELLED" }));

    fireEvent.click(screen.getByRole("button", { name: "Siparişi iptal et" }));
    fireEvent.click(screen.getByRole("button", { name: "İptali onayla" }));

    expect(await screen.findAllByText("İptal edildi")).not.toHaveLength(0);
    expect(api.getOrder).toHaveBeenCalledTimes(2);
  });
});

describe("OrderDetailScreen — following the order", () => {
  it("reads the order again every eight seconds and shows the new status", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderWithIntl(<OrderDetailScreen orderId={ID} />);
    await screen.findByText("Siparişin alındı, mutfağa iletiliyor.");
    api.getOrder.mockResolvedValue(orderDetail({ fulfillmentStatus: "READY" }));

    await act(() => vi.advanceTimersByTimeAsync(8_000));

    expect(await screen.findByText("Siparişin hazır, birazdan masana gelecek.")).toBeInTheDocument();
  });

  it("stops reading a finished order", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.getOrder.mockResolvedValue(orderDetail({ fulfillmentStatus: "COMPLETED" }));
    renderWithIntl(<OrderDetailScreen orderId={ID} />);
    await screen.findByText("Sipariş tamamlandı.");

    await act(() => vi.advanceTimersByTimeAsync(30_000));

    expect(api.getOrder).toHaveBeenCalledTimes(1);
  });

  it("keeps showing the order when a refresh fails", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderWithIntl(<OrderDetailScreen orderId={ID} />);
    await screen.findByText("Siparişin alındı, mutfağa iletiliyor.");
    api.getOrder.mockRejectedValue(new ApiError(0));
    api.getOrderHistory.mockRejectedValue(new ApiError(0));

    await act(() => vi.advanceTimersByTimeAsync(8_000));

    await waitFor(() => expect(api.getOrder).toHaveBeenCalledTimes(2));
    expect(screen.getByText("Siparişin alındı, mutfağa iletiliyor.")).toBeInTheDocument();
    expect(screen.getByText("Gerekçe: mutfak aldı")).toBeInTheDocument();
  });
});
