import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@test/render-with-intl";
import { cancellation, orderDetail, orderItem } from "@test/order-fixtures";
import { ApiError } from "@/shared/lib/api";

const api = vi.hoisted(() => ({ cancelOrder: vi.fn() }));
vi.mock("../api/order-api", () => api);

import { CancelOrderPanel } from "./cancel-order-panel";

const twoLines = orderDetail({
  items: [
    orderItem({ orderItemId: "oi-1", name: "Izgara Köfte", quantity: 2, remainingQuantity: 2 }),
    orderItem({ orderItemId: "oi-2", name: "Ayran", quantity: 1, remainingQuantity: 1 }),
    orderItem({ orderItemId: "oi-3", name: "Çorba", quantity: 1, cancelledQuantity: 1, remainingQuantity: 0 }),
  ],
});

function open(order = orderDetail(), onDone = vi.fn()) {
  renderWithIntl(<CancelOrderPanel order={order} onDone={onDone} />);
  fireEvent.click(screen.getByRole("button", { name: "Siparişi iptal et" }));
  return onDone;
}

const confirm = () => fireEvent.click(screen.getByRole("button", { name: "İptali onayla" }));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("CancelOrderPanel — when it is offered", () => {
  it.each(["RECEIVED", "PREPARING"] as const)("offers the cancellation of a %s order", (fulfillmentStatus) => {
    renderWithIntl(<CancelOrderPanel order={orderDetail({ fulfillmentStatus })} onDone={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Siparişi iptal et" })).toBeInTheDocument();
  });

  it.each(["READY", "SERVED", "COMPLETED"] as const)("only explains that a %s order cannot be cancelled here", (fulfillmentStatus) => {
    renderWithIntl(<CancelOrderPanel order={orderDetail({ fulfillmentStatus })} onDone={vi.fn()} />);
    expect(screen.getByText(/buradan iptal edilemez/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Siparişi iptal et" })).not.toBeInTheDocument();
  });

  it("shows nothing for an order that is already cancelled", () => {
    const { container } = renderWithIntl(<CancelOrderPanel order={orderDetail({ fulfillmentStatus: "CANCELLED" })} onDone={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("can be opened and closed again without asking anything", () => {
    open();
    expect(screen.getByRole("heading", { name: "Siparişi iptal et" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Vazgeç, siparişi koru" }));
    expect(screen.queryByRole("heading", { name: "Siparişi iptal et" })).not.toBeInTheDocument();
    expect(api.cancelOrder).not.toHaveBeenCalled();
  });
});

describe("CancelOrderPanel — cancelling", () => {
  it("cancels the whole order under an idempotency key and tells the order screen to reload", async () => {
    api.cancelOrder.mockResolvedValue(cancellation());
    const onDone = open();

    confirm();

    expect(await screen.findByRole("status")).toHaveTextContent("Siparişin iptal edildi.");
    expect(api.cancelOrder).toHaveBeenCalledWith(
      "11111111-1111-4111-8111-111111111111",
      { cancelAll: true },
      expect.stringMatching(/^[0-9a-f-]{36}$/),
    );
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  });

  it("says a request is only a request while the kitchen has to confirm it", async () => {
    api.cancelOrder.mockResolvedValue(cancellation({ status: "REQUESTED", kitchenConfirmationRequired: true }));
    open(orderDetail({ fulfillmentStatus: "PREPARING" }));

    confirm();

    expect(await screen.findByText(/İptal talebin mutfağa iletildi/)).toBeInTheDocument();
    expect(screen.queryByText("Siparişin iptal edildi.")).not.toBeInTheDocument();
  });

  it("sends the chosen reasons and the trimmed explanation, and none that were not chosen", async () => {
    api.cancelOrder.mockResolvedValue(cancellation());
    open();

    fireEvent.click(screen.getByRole("checkbox", { name: "Fikrimi değiştirdim" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Çok bekledim" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Çok bekledim" }));
    fireEvent.change(screen.getByLabelText("Açıklama (isteğe bağlı)"), { target: { value: "  acelem var  " } });
    confirm();

    await waitFor(() => expect(api.cancelOrder).toHaveBeenCalled());
    expect(api.cancelOrder.mock.calls[0][1]).toEqual({
      cancelAll: true,
      reasonCodes: ["CHANGED_MIND"],
      reasonText: "acelem var",
    });
  });

  it("cancels only the chosen units of the chosen lines, and never offers a line with nothing left", async () => {
    api.cancelOrder.mockResolvedValue(cancellation({ scope: "PARTIAL" }));
    open(twoLines);

    fireEvent.click(screen.getByRole("radio", { name: "Yalnız seçtiğim ürünleri" }));
    expect(screen.queryByLabelText("Çorba için iptal edilecek adet")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Izgara Köfte için iptal edilecek adet"), { target: { value: "1" } });
    confirm();

    await waitFor(() => expect(api.cancelOrder).toHaveBeenCalled());
    expect(api.cancelOrder.mock.calls[0][1]).toEqual({ items: [{ orderItemId: "oi-1", quantity: 1 }] });
  });

  it("cannot choose more units than are left of a line", () => {
    open(twoLines);
    fireEvent.click(screen.getByRole("radio", { name: "Yalnız seçtiğim ürünleri" }));

    const options = screen.getByLabelText("Ayran için iptal edilecek adet").querySelectorAll("option");

    expect(Array.from(options, (option) => option.textContent)).toEqual(["0", "1"]);
  });

  it("asks for at least one product instead of sending an empty cancellation", () => {
    open(twoLines);
    fireEvent.click(screen.getByRole("radio", { name: "Yalnız seçtiğim ürünleri" }));

    confirm();

    expect(screen.getByRole("alert")).toHaveTextContent("İptal edilecek en az bir ürün seç.");
    expect(api.cancelOrder).not.toHaveBeenCalled();
  });

  it("explains a refusal and uses a new key when the customer asks again", async () => {
    api.cancelOrder.mockRejectedValueOnce(new ApiError(409, { code: "CANCELLATION_NOT_ALLOWED" })).mockResolvedValueOnce(cancellation());
    open();

    confirm();
    expect(await screen.findByText(/artık iptal edilemiyor/)).toBeInTheDocument();
    confirm();

    expect(await screen.findByText("Siparişin iptal edildi.")).toBeInTheDocument();
    expect(api.cancelOrder.mock.calls[1][2]).not.toBe(api.cancelOrder.mock.calls[0][2]);
  });

  it("does not send a second request while one is on its way", async () => {
    api.cancelOrder.mockReturnValue(new Promise(() => undefined));
    open();

    confirm();

    expect(await screen.findByRole("button", { name: "İptal gönderiliyor…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Vazgeç, siparişi koru" })).toBeDisabled();
    expect(api.cancelOrder).toHaveBeenCalledTimes(1);
  });

  it("locks the form after an unknown outcome and retries with exactly the same request", async () => {
    api.cancelOrder.mockRejectedValueOnce(new ApiError(0)).mockResolvedValueOnce(cancellation());
    const onDone = open();
    fireEvent.change(screen.getByLabelText("Açıklama (isteğe bağlı)"), { target: { value: "acelem var" } });

    confirm();

    expect(await screen.findByText("İptalin sonucunu öğrenemedik")).toBeInTheDocument();
    expect(screen.getByLabelText("Açıklama (isteğe bağlı)")).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Tekrar dene" }));

    expect(await screen.findByText("Siparişin iptal edildi.")).toBeInTheDocument();
    const [first, second] = api.cancelOrder.mock.calls;
    expect(second[1]).toEqual(first[1]);
    expect(second[2]).toBe(first[2]);
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  });
});
