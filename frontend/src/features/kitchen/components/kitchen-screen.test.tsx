import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@test/render-with-intl";
import { ApiError } from "@/shared/lib/api";
import type {
  ClosedProduct,
  KitchenOrderDetail,
  KitchenOrderSummary,
  OrderCancellation,
  Page,
} from "../model/types";

const api = vi.hoisted(() => ({
  listOrders: vi.fn(),
  readOrder: vi.fn(),
  startPreparation: vi.fn(),
  markReady: vi.fn(),
  listCancellationRequests: vi.fn(),
  requestCancellation: vi.fn(),
  listOrderCancellations: vi.fn(),
  answerOrderCancellation: vi.fn(),
  listClosedProducts: vi.fn(),
  listCatalog: vi.fn(),
  listPendingCancellations: vi.fn(),
  listWaste: vi.fn(),
  recordWaste: vi.fn(),
  readDailyReport: vi.fn(),
  readAvailability: vi.fn(),
  changeAvailability: vi.fn(),
}));
const role = vi.hoisted(() => ({ current: "KITCHEN" as string | null }));
vi.mock("../api/kitchen-api", () => api);
vi.mock("@/features/auth", () => ({ useStaffRole: () => role.current }));

import { KitchenScreen } from "./kitchen-screen";

const ORDER = "11111111-1111-4111-8111-111111111111";
const ITEM = "33333333-3333-4333-8333-333333333333";
const PRODUCT = "22222222-2222-4222-8222-222222222222";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const summary = (more: Partial<KitchenOrderSummary> = {}): KitchenOrderSummary => ({
  orderId: ORDER,
  orderNumber: "A-12",
  tableNumber: "5",
  tableSessionId: "s-1",
  status: "WAITING",
  receivedAt: new Date(Date.now() - 4 * 60_000).toISOString(),
  newArrival: true,
  itemCount: 2,
  cancelledAt: null,
  cancellationReason: null,
  ...more,
});

const detail = (more: Partial<KitchenOrderDetail> = {}): KitchenOrderDetail => ({
  orderId: ORDER,
  orderNumber: "A-12",
  tableNumber: "5",
  tableSessionId: "s-1",
  status: "WAITING",
  receivedAt: new Date().toISOString(),
  startedAt: null,
  readyAt: null,
  cancelledAt: null,
  cancellationReason: null,
  items: [
    {
      orderItemId: ITEM,
      productId: PRODUCT,
      productName: "Izgara Köfte",
      quantity: 2,
      note: "Az pişmiş",
      options: [
        { action: "REMOVE", optionId: "o-1", name: "Soğan", quantity: 1, note: null },
        { action: "ADD", optionId: "o-2", name: "Peynir", quantity: 2, note: null },
      ],
    },
  ],
  ...more,
});

const pageOf = <T,>(content: T[]): Page<T> => ({
  content,
  page: 0,
  size: 20,
  totalElements: content.length,
  totalPages: 1,
});

const question = (more: Partial<OrderCancellation> = {}): OrderCancellation => ({
  cancellationId: "c-1",
  orderId: ORDER,
  scope: "FULL",
  items: [],
  requestedAt: new Date().toISOString(),
  status: "AWAITING_KITCHEN",
  answeredAt: null,
  answeredByUserId: null,
  rejectionCode: null,
  orderOutcome: null,
  orderDecidedAt: null,
  orderRejectionCode: null,
  ...more,
});

const press = (name: string | RegExp, scope: Pick<typeof screen, "getByRole"> = screen) =>
  fireEvent.click(scope.getByRole("button", { name }));
const dialog = () => within(screen.getByRole("dialog"));

/** `timeZone` fixes the provider's zone, which the report and waste screens start from; by default it is the runner's. */
async function open(orders: KitchenOrderSummary[] = [summary()], { timeZone }: { timeZone?: string } = {}) {
  api.listOrders.mockResolvedValue(pageOf(orders));
  const view = renderWithIntl(<KitchenScreen />, timeZone ? { timeZone } : undefined);
  if (orders.length > 0) await screen.findByRole("heading", { level: 2, name: "Masa 5" });
  return view;
}

async function openDetail() {
  await open();
  press("Ayrıntılar");
  return screen.findByRole("region", { name: "Ürünler" });
}

beforeEach(() => {
  vi.resetAllMocks();
  role.current = "KITCHEN";
  api.readOrder.mockResolvedValue(detail());
  api.listCancellationRequests.mockResolvedValue([]);
  api.listOrderCancellations.mockResolvedValue([]);
  api.listPendingCancellations.mockResolvedValue(pageOf([]));
  api.listCatalog.mockResolvedValue(pageOf([]));
  api.listWaste.mockResolvedValue(pageOf([]));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("KitchenScreen", () => {
  it("shows the queue of active orders, oldest first, with table, order, items, state and time", async () => {
    const second = summary({ orderId: "o-2", tableNumber: "9", orderNumber: "A-13", status: "PREPARING", newArrival: false });
    await open([summary(), second]);

    expect(api.listOrders).toHaveBeenCalledWith("ACTIVE", 0);
    const titles = screen.getAllByRole("heading", { level: 2 }).map(({ textContent }) => textContent);
    expect(titles).toEqual(["Masa 5", "Masa 9"]);
    const first = within(screen.getAllByRole("listitem")[0]);
    expect(first.getByText("Sipariş A-12 · 2 ürün")).toBeInTheDocument();
    expect(first.getByText("Yeni")).toBeInTheDocument();
    expect(first.getByText("Bekliyor")).toBeInTheDocument();
    expect(first.getByText(/4 dakika önce/)).toBeInTheDocument();
    expect(within(screen.getAllByRole("listitem")[1]).getByText("Hazırlanıyor")).toBeInTheDocument();
    expect(screen.getByText("2 sipariş")).toBeInTheDocument();
  });

  it("says that the orders are loading, and that there are none", async () => {
    api.listOrders.mockReturnValue(new Promise(() => undefined));
    const { unmount } = renderWithIntl(<KitchenScreen />);
    expect(screen.getByText("Siparişler yükleniyor…")).toBeInTheDocument();
    unmount();

    await open([]);
    expect(
      await screen.findByText("Bekleyen ya da hazırlanan sipariş yok. Yeni siparişler geldikçe burada görünür."),
    ).toBeInTheDocument();
  });

  it("explains a failed reading and reads again on demand", async () => {
    api.listOrders.mockRejectedValueOnce(new ApiError(0)).mockResolvedValue(pageOf([summary()]));
    renderWithIntl(<KitchenScreen />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Sunucuya ulaşılamadı.");
    press("Tekrar dene");
    expect(await screen.findByRole("heading", { level: 2, name: "Masa 5" })).toBeInTheDocument();
  });

  it("tells the remaining time of a rate limit on reading", async () => {
    api.listOrders.mockRejectedValue(new ApiError(429, { retryAfterSeconds: 30 }));
    renderWithIntl(<KitchenScreen />);
    expect(await screen.findByRole("alert")).toHaveTextContent("30 saniye sonra tekrar deneyin");
  });

  it("reads another state's queue when it is chosen", async () => {
    await open();
    api.listOrders.mockResolvedValue(pageOf([summary({ status: "READY", newArrival: false })]));
    press("Hazır");
    await waitFor(() => expect(api.listOrders).toHaveBeenLastCalledWith("READY", 0));
    expect(await screen.findByText("Hazır", { selector: "span" })).toBeInTheDocument();
    expect(screen.queryByText(/saniyede bir yenilenir/)).not.toBeInTheDocument();
  });

  it("starts preparing a waiting order with an Idempotency-Key and reads the queue again", async () => {
    await open();
    api.startPreparation.mockResolvedValue(detail({ status: "PREPARING" }));
    press("Hazırlamaya başla");

    expect(await screen.findByText("Masa 5, sipariş A-12 hazırlanıyor.")).toBeInTheDocument();
    expect(api.startPreparation).toHaveBeenCalledWith(ORDER, expect.stringMatching(UUID));
    expect(api.listOrders).toHaveBeenCalledTimes(2);
  });

  it("marks a prepared order ready", async () => {
    await open([summary({ status: "PREPARING", newArrival: false })]);
    api.markReady.mockResolvedValue(detail({ status: "READY" }));
    press("Hazır", within(screen.getByRole("listitem")));

    expect(await screen.findByText("Masa 5, sipariş A-12 hazır.")).toBeInTheDocument();
    expect(api.markReady).toHaveBeenCalledWith(ORDER, expect.stringMatching(UUID));
  });

  it("sends a command only once however often it is pressed while it is on its way", async () => {
    await open();
    api.startPreparation.mockReturnValue(new Promise(() => undefined));
    press("Hazırlamaya başla");
    const busy = await screen.findByRole("button", { name: "Gönderiliyor…" });
    expect(busy).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(busy);
    fireEvent.click(busy);
    expect(api.startPreparation).toHaveBeenCalledTimes(1);
  });

  it("repeats a command whose answer was lost with the same key", async () => {
    await open();
    api.startPreparation.mockRejectedValueOnce(new ApiError(0)).mockResolvedValue(detail({ status: "PREPARING" }));
    press("Hazırlamaya başla");
    expect(await screen.findByText(/Sunucuya ulaşılamadı/)).toBeInTheDocument();
    press("Hazırlamaya başla");
    await screen.findByText("Masa 5, sipariş A-12 hazırlanıyor.");
    const [first, second] = api.startPreparation.mock.calls.map(([, key]) => key);
    expect(second).toBe(first);
  });

  it("holds the commands back for the Retry-After of a rate limit and does not repeat them", async () => {
    await open();
    api.startPreparation.mockRejectedValue(new ApiError(429, { retryAfterSeconds: 12 }));
    press("Hazırlamaya başla");

    expect(
      await screen.findByText("Kısa sürede çok fazla işlem yapıldı. 12 saniye sonra tekrar deneyin."),
    ).toBeInTheDocument();
    const button = screen.getByRole("button", { name: "Hazırlamaya başla" });
    expect(button).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(button);
    expect(api.startPreparation).toHaveBeenCalledTimes(1);
  });

  it("shows the current state after a conflict instead of a success", async () => {
    await open();
    api.startPreparation.mockRejectedValue(new ApiError(409));
    press("Hazırlamaya başla");
    expect(await screen.findByText(/Kayıt bu sırada değişti/)).toBeInTheDocument();
    expect(api.listOrders).toHaveBeenCalledTimes(2);
  });

  it("opens an order with its items, removed and added ingredients, the note and its times", async () => {
    const items = await openDetail();
    const line = within(items).getByRole("listitem");
    expect(line).toHaveTextContent("2×Izgara Köfte");
    expect(line).toHaveTextContent("Çıkar: Soğan");
    expect(line).toHaveTextContent("Ekle: 2× Peynir");
    expect(line).toHaveTextContent("Not: Az pişmiş");
    expect(screen.getByText("Geldi")).toBeInTheDocument();
    expect(screen.getByText("Bu sipariş için iptal talebi yok.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ayrıntıları gizle" })).toHaveAttribute("aria-expanded", "true");
  });

  it("asks the Order service to cancel, requiring an explanation for the reason Other", async () => {
    await openDetail();
    api.requestCancellation.mockResolvedValue({});
    press("İptal talebi gönder");
    fireEvent.click(dialog().getByRole("radio", { name: "Diğer" }));
    press("Talebi gönder", dialog());
    expect(dialog().getByRole("alert")).toHaveTextContent("Diğer nedeni için 1–300 karakterlik bir açıklama yazın.");
    expect(api.requestCancellation).not.toHaveBeenCalled();
    expect(dialog().getByText(/misafir de okuyabilir/)).toBeInTheDocument();

    fireEvent.change(dialog().getByLabelText("Açıklama"), { target: { value: "  Masa ayrıldı  " } });
    press("Talebi gönder", dialog());
    await waitFor(() =>
      expect(api.requestCancellation).toHaveBeenCalledWith(
        ORDER,
        { reasonCode: "OTHER", reasonText: "Masa ayrıldı" },
        expect.stringMatching(UUID),
      ),
    );
    expect(await screen.findByText("İptal talebi gönderildi. Kararı Order servisi verecek.")).toBeInTheDocument();
  });

  it("can name the item that ran out of stock", async () => {
    await openDetail();
    api.requestCancellation.mockResolvedValue({});
    press("İptal talebi gönder");
    fireEvent.click(dialog().getByRole("radio", { name: "Ürün tükendi" }));
    fireEvent.click(dialog().getByRole("radio", { name: "Izgara Köfte" }));
    press("Talebi gönder", dialog());
    await waitFor(() =>
      expect(api.requestCancellation).toHaveBeenCalledWith(
        ORDER,
        { reasonCode: "OUT_OF_STOCK", productId: PRODUCT, orderItemId: ITEM },
        expect.any(String),
      ),
    );
  });

  it("does not offer a second request while one waits for the Order service", async () => {
    api.listCancellationRequests.mockResolvedValue([
      {
        requestId: "r-1",
        orderId: ORDER,
        status: "REQUESTED",
        reasonCode: "KITCHEN_ERROR",
        reasonText: null,
        productId: null,
        orderItemId: null,
        requestedAt: new Date().toISOString(),
        requestedByUserId: "u-1",
        decidedAt: null,
        decisionReasonCode: null,
      },
    ]);
    await openDetail();
    expect(screen.getByText("Mutfağın iptal talebi: Mutfak hatası")).toBeInTheDocument();
    expect(screen.getByText(/sipariş henüz iptal edilmedi/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "İptal talebi gönder" })).toBeDisabled();
  });

  it("answers the Order service's cancellation question after a confirmation", async () => {
    api.listOrderCancellations.mockResolvedValue([question()]);
    api.answerOrderCancellation.mockResolvedValue(question({ status: "REJECTED" }));
    await openDetail();

    expect(screen.getByText("Order servisi siparişin tamamını iptal etmek için mutfağın onayını istiyor")).toBeInTheDocument();
    press("Reddet");
    expect(dialog().getByText("İptal reddedilsin mi?")).toBeInTheDocument();
    press("Reddet", dialog());

    await waitFor(() =>
      expect(api.answerOrderCancellation).toHaveBeenCalledWith(ORDER, "c-1", "REJECTED", expect.stringMatching(UUID)),
    );
    expect(await screen.findByText("Ret gönderildi. Sipariş sürüyor.")).toBeInTheDocument();
  });

  it("only lets a ready order's question be refused", async () => {
    api.readOrder.mockResolvedValue(detail({ status: "READY", startedAt: new Date().toISOString() }));
    api.listOrderCancellations.mockResolvedValue([question()]);
    await open([summary({ status: "READY", newArrival: false })]);
    press("Ayrıntılar");

    expect(await screen.findByText(/yalnızca reddedilebilir/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "İptali onayla" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reddet" })).toBeInTheDocument();
  });

  it("keeps the kitchen's answer and the Order service's outcome apart", async () => {
    api.listOrderCancellations.mockResolvedValue([question({ status: "APPROVED", orderOutcome: "REJECTED" })]);
    await openDetail();
    expect(screen.getByText("Mutfak onayladı")).toBeInTheDocument();
    expect(screen.getByText(/Order servisi iptal etmedi/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reddet" })).not.toBeInTheDocument();
  });

  it("closes a product of an order against the version Menu answered", async () => {
    await openDetail();
    api.readAvailability.mockResolvedValue({ productId: PRODUCT, status: "AVAILABLE", version: 3 });
    api.changeAvailability.mockResolvedValue({
      productId: PRODUCT,
      status: "TEMPORARILY_CLOSED",
      outcome: "APPLIED",
      replayed: false,
      version: 4,
    });
    press("Ürünü kapat");

    expect(await dialog().findByText("Şu anki durumu: Satışta.")).toBeInTheDocument();
    fireEvent.click(dialog().getByRole("radio", { name: "Geçici olarak kapalı" }));
    press("Satışa kapat", dialog());

    await waitFor(() =>
      expect(api.changeAvailability).toHaveBeenCalledWith(
        PRODUCT,
        { status: "TEMPORARILY_CLOSED", reasonCode: "TEMPORARILY_CLOSED", expectedVersion: 3 },
        expect.stringMatching(UUID),
      ),
    );
    expect(await screen.findByText("Izgara Köfte geçici olarak kapatıldı.")).toBeInTheDocument();
  });

  it("reads the product again when it changed meanwhile", async () => {
    await openDetail();
    api.readAvailability.mockResolvedValue({ productId: PRODUCT, status: "AVAILABLE", version: 3 });
    api.changeAvailability.mockRejectedValue(new ApiError(409));
    press("Ürünü kapat");
    await dialog().findByText("Şu anki durumu: Satışta.");
    press("Satışa kapat", dialog());

    await waitFor(() => expect(api.readAvailability).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(/Kayıt bu sırada değişti/)).toBeInTheDocument();
  });

  it("lists the closed products and reopens one", async () => {
    const closed: ClosedProduct = {
      productId: PRODUCT,
      productName: "Ayran",
      status: "OUT_OF_STOCK",
      reasonCode: "OUT_OF_STOCK",
      reasonText: "Tedarik gelmedi",
      changedAt: new Date().toISOString(),
      changedByUserId: "u-1",
      version: 7,
      published: true,
      active: true,
    };
    api.listCatalog.mockResolvedValue(pageOf([closed]));
    api.readAvailability.mockResolvedValue({ productId: PRODUCT, status: "OUT_OF_STOCK", version: 7 });
    api.changeAvailability.mockResolvedValue({
      productId: PRODUCT,
      status: "AVAILABLE",
      outcome: "APPLIED",
      replayed: false,
      version: 8,
    });
    await open();
    press("Ürünler");

    expect(await screen.findByRole("heading", { level: 2, name: "Ayran" })).toBeInTheDocument();
    expect(screen.getByText("Tedarik gelmedi · OUT_OF_STOCK")).toBeInTheDocument();
    press("Satış durumunu yönet");
    await dialog().findByText(/Şu anki durumu/);
    press("Satışa aç", dialog());

    await waitFor(() =>
      expect(api.changeAvailability).toHaveBeenCalledWith(
        PRODUCT,
        { status: "AVAILABLE", expectedVersion: 7 },
        expect.stringMatching(UUID),
      ),
    );
    expect(await screen.findByText("Ayran yeniden satışta.")).toBeInTheDocument();
    expect(api.listCatalog).toHaveBeenCalledTimes(2);
  });

  it("shows an unavailable Menu as a failure, never as an empty list", async () => {
    api.listCatalog.mockRejectedValue(new ApiError(503));
    await open();
    press("Ürünler");
    expect(await screen.findByText(/Servis şu anda yanıt vermiyor/)).toBeInTheDocument();
    expect(screen.queryByText(/Satışa kapalı ürün yok/)).not.toBeInTheDocument();
  });

  it("shows the restaurant's pending cancellation queue and opens the related order", async () => {
    api.listPendingCancellations.mockResolvedValue(pageOf([{
      cancellationId: "c-1", orderId: ORDER, orderNumber: "A-12", tableNumber: "5",
      scope: "FULL", items: [], requestedAt: new Date().toISOString(), status: "AWAITING_KITCHEN",
    }]));
    api.listOrderCancellations.mockResolvedValue([question()]);
    await open();
    press("Bekleyen iptaller");
    expect(await screen.findByText(/1 bekleyen talep/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /A-12/ })).toHaveTextContent("5");
    press("Siparişi ve talebi aç");
    expect(await screen.findByText(/Order servisi siparişin tamamını iptal etmek/)).toBeInTheDocument();
  });

  it("removes a cancellation from the pending screen after Kitchen answers it", async () => {
    api.listPendingCancellations.mockResolvedValueOnce(pageOf([{
      cancellationId: "c-1", orderId: ORDER, orderNumber: "A-12", tableNumber: "5",
      scope: "FULL", items: [], requestedAt: new Date().toISOString(), status: "AWAITING_KITCHEN",
    }])).mockResolvedValue(pageOf([]));
    api.listOrderCancellations.mockResolvedValue([question()]);
    api.answerOrderCancellation.mockResolvedValue(question({ status: "REJECTED" }));
    await open();
    press("Bekleyen iptaller");
    await screen.findByText(/1 bekleyen talep/);
    press("Siparişi ve talebi aç");
    await screen.findByText(/Order servisi siparişin tamamını iptal etmek/);
    press("Reddet");
    press("Reddet", dialog());
    await waitFor(() => expect(api.listPendingCancellations).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Bekleyen talep yok")).toBeInTheDocument();
  });

  it("loads the last valid page after answering its only cancellation", async () => {
    const first = { ...question({ cancellationId: "c-first" }), orderNumber: "A-11", tableNumber: "5" };
    const last = { ...question(), orderNumber: "A-12", tableNumber: "5" };
    api.listPendingCancellations
      .mockResolvedValueOnce({ ...pageOf([first]), totalElements: 21, totalPages: 2 })
      .mockResolvedValueOnce({ ...pageOf([last]), page: 1, totalElements: 21, totalPages: 2 })
      .mockResolvedValueOnce({ ...pageOf([]), page: 1, totalElements: 20 })
      .mockResolvedValue({ ...pageOf([first]), totalElements: 20 });
    api.listOrderCancellations.mockResolvedValue([question()]);
    api.answerOrderCancellation.mockResolvedValue(question({ status: "REJECTED" }));
    await open();
    press("Bekleyen iptaller");
    await screen.findByRole("heading", { name: /A-11/ });
    press("Sonraki");
    await screen.findByRole("heading", { name: /A-12/ });
    press("Siparişi ve talebi aç");
    await screen.findByText(/Order servisi siparişin tamamını iptal etmek/);
    press("Reddet");
    press("Reddet", dialog());
    expect(await screen.findByRole("heading", { name: /A-11/ })).toBeInTheDocument();
    expect(api.listPendingCancellations.mock.calls.map(([page]) => page)).toEqual([0, 1, 1, 0]);
  });

  it("loads the last valid catalog page after reopening its only product", async () => {
    const product = (productId: string, productName: string) => ({
      productId, productName, status: "OUT_OF_STOCK" as const, reasonCode: "OUT_OF_STOCK", reasonText: null,
      changedAt: new Date().toISOString(), version: 3, published: true,
    });
    api.listCatalog
      .mockResolvedValueOnce({ ...pageOf([product("p-first", "Ayran")]), totalElements: 21, totalPages: 2 })
      .mockResolvedValueOnce({ ...pageOf([product(PRODUCT, "Izgara Köfte")]), page: 1, totalElements: 21, totalPages: 2 })
      .mockResolvedValueOnce({ ...pageOf([]), page: 1, totalElements: 20 })
      .mockResolvedValue({ ...pageOf([product("p-first", "Ayran")]), totalElements: 20 });
    api.readAvailability.mockResolvedValue({ productId: PRODUCT, status: "OUT_OF_STOCK", version: 3 });
    api.changeAvailability.mockResolvedValue({ productId: PRODUCT, status: "AVAILABLE", outcome: "APPLIED", replayed: false, version: 4 });
    await open();
    press("Ürünler");
    await screen.findByRole("heading", { name: "Ayran" });
    press("Sonraki");
    await screen.findByRole("heading", { name: "Izgara Köfte" });
    press("Satış durumunu yönet");
    await dialog().findByText(/Şu anki durumu/);
    press("Satışa aç", dialog());

    expect(await screen.findByRole("heading", { name: "Ayran" })).toBeInTheDocument();
    expect(screen.queryByText("Bu ölçütlere uygun ürün bulunamadı.")).not.toBeInTheDocument();
    expect(api.listCatalog.mock.calls.map(([page]) => page)).toEqual([0, 1, 1, 0]);
  });

  it("filters products using the signed catalog read without altering availability", async () => {
    api.listCatalog.mockResolvedValue(pageOf([{
      productId: PRODUCT, productName: "Ayran", status: "AVAILABLE", reasonCode: null,
      reasonText: null, changedAt: new Date().toISOString(), version: 0, published: true,
    }]));
    await open();
    press("Ürünler");
    expect(await screen.findByRole("heading", { name: "Ayran" })).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: /Ürün adı/ }), { target: { value: "Ayr" } });
    press("Ara");
    await waitFor(() => expect(api.listCatalog).toHaveBeenLastCalledWith(0, undefined, "Ayr"));
    expect(api.changeAvailability).not.toHaveBeenCalled();
  });

  it("records waste only after selecting a real catalog product", async () => {
    api.listCatalog.mockResolvedValue(pageOf([{
      productId: PRODUCT, productName: "Ayran", status: "AVAILABLE", reasonCode: null,
      reasonText: null, changedAt: new Date().toISOString(), version: 0, published: true,
    }]));
    api.recordWaste.mockResolvedValue({});
    await open();
    press("Fire kayıtları");
    await screen.findByRole("option", { name: "Ayran" });
    press("Ara");
    expect(api.recordWaste).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole("combobox", { name: "Ürün" }), { target: { value: PRODUCT } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Porsiyon miktarı" }), { target: { value: "3" } });
    press("Kaydet");
    await waitFor(() => expect(api.recordWaste).toHaveBeenCalledWith(
      PRODUCT, 3, "WRONG_PREPARATION", "", expect.stringMatching(UUID),
    ));
    expect(await screen.findByText("Fire kaydı oluşturuldu.")).toBeInTheDocument();
  });

  it("shows backend report metrics and the selected business day", async () => {
    api.readDailyReport.mockResolvedValue({
      date: "2026-12-02", timeZone: "Europe/Istanbul", windowStart: "2026-12-01T21:00:00Z",
      windowEnd: "2026-12-02T21:00:00Z", dayComplete: false,
      orders: { received: 4, currentStatusOfReceived: { waiting: 1, preparing: 2, ready: 1, cancelled: 0 },
        duringDay: { becameReady: 1, cancelled: 0 } },
      waste: { totalQuantity: 3, recordCount: 1, byReason: [{ reasonCode: "SPOILAGE", quantity: 3, records: 1 }] },
    });
    // The restaurant's zone, not the machine's: CI runs in UTC.
    await open([summary()], { timeZone: "Europe/Istanbul" });
    press("Günlük rapor");
    expect(await screen.findByText("Alınan sipariş")).toBeInTheDocument();
    expect(screen.queryByText("3 sipariş hazır oldu")).not.toBeInTheDocument();
    expect(screen.getByText(/1 sipariş hazır oldu/)).toBeInTheDocument();
    expect(screen.getByText("Bozulma")).toBeInTheDocument();
    expect(api.readDailyReport).toHaveBeenCalledWith(expect.any(String), "Europe/Istanbul");

    fireEvent.change(screen.getByRole("textbox", { name: "Restoran saat dilimi" }), {
      target: { value: "Europe/Berlin" },
    });
    press("Raporu göster");
    await waitFor(() => expect(api.readDailyReport).toHaveBeenLastCalledWith(expect.any(String), "Europe/Berlin"));
    press("Fire kayıtları");
    fireEvent.change(screen.getByLabelText("Tarih"), { target: { value: "2026-10-25" } });
    press("Filtrele");
    await waitFor(() => expect(api.listWaste).toHaveBeenLastCalledWith(
      0, undefined, "2026-10-24T22:00:00.000Z", "2026-10-25T23:00:00.000Z",
    ));
  });

  it("shows a waste entry's time in the zone its day is filtered by, not the device's", async () => {
    api.readDailyReport.mockResolvedValue({
      date: "2026-10-25", timeZone: "Europe/Berlin", windowStart: "2026-10-24T22:00:00Z",
      windowEnd: "2026-10-25T23:00:00Z", dayComplete: true,
      orders: { received: 0, currentStatusOfReceived: { waiting: 0, preparing: 0, ready: 0, cancelled: 0 },
        duringDay: { becameReady: 0, cancelled: 0 } },
      waste: { totalQuantity: 0, recordCount: 0, byReason: [] },
    });
    // 22:30 UTC on 25 October is 23:30 in Berlin (winter time from that day) and already 26 October in Istanbul.
    api.listWaste.mockResolvedValue(pageOf([{
      id: "w-1", productId: PRODUCT, productName: "Ayran", quantity: 2, reasonCode: "SPOILAGE", description: null,
      orderId: null, recordedAt: "2026-10-25T22:30:00Z", recordedByUserId: "u-1",
    }]));
    await open([summary()], { timeZone: "Europe/Istanbul" });
    press("Günlük rapor");
    fireEvent.change(await screen.findByRole("textbox", { name: "Restoran saat dilimi" }), {
      target: { value: "Europe/Berlin" },
    });
    press("Raporu göster");
    await waitFor(() => expect(api.readDailyReport).toHaveBeenLastCalledWith(expect.any(String), "Europe/Berlin"));
    press("Fire kayıtları");

    expect(await screen.findByText(/25 Eki 2026 23:30/)).toBeInTheDocument();
    expect(screen.queryByText(/26 Eki 2026 01:30/)).not.toBeInTheDocument();
  });

  it("lets an administrator read but leaves out every kitchen action", async () => {
    role.current = "ADMIN";
    await open();
    expect(screen.getByText(/Mutfak işlemlerini yalnızca mutfak personeli yapabilir/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Hazırlamaya başla" })).not.toBeInTheDocument();
    press("Ayrıntılar");
    await screen.findByRole("region", { name: "Ürünler" });
    expect(screen.queryByRole("button", { name: "Ürünü kapat" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "İptal talebi gönder" })).not.toBeInTheDocument();
  });

  it("does not let a waiter in and asks the service nothing", () => {
    role.current = "WAITER";
    renderWithIntl(<KitchenScreen />);
    expect(screen.getByText("Mutfak ekranını yalnızca mutfak personeli ve yöneticiler görebilir.")).toBeInTheDocument();
    expect(api.listOrders).not.toHaveBeenCalled();
  });

  it("explains a refusal by the service, which decides the role itself", async () => {
    await open();
    api.startPreparation.mockRejectedValue(new ApiError(403));
    press("Hazırlamaya başla");
    expect(await screen.findByText("Bu işlemi yalnızca mutfak personeli yapabilir.")).toBeInTheDocument();
  });

  it("updates the relative time without asking the service", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await open();
    expect(screen.getByText(/4 dakika önce/)).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(screen.getByText(/5 dakika önce/)).toBeInTheDocument();
  });
});
