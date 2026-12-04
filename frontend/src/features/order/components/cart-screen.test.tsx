import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@test/render-with-intl";
import { cart, cartItem, emptyCart, placedOrder } from "@test/order-fixtures";
import { ApiError } from "@/shared/lib/api";

const api = vi.hoisted(() => ({
  getCart: vi.fn(),
  setCartItemQuantity: vi.fn(),
  removeCartItem: vi.fn(),
  clearCart: vi.fn(),
  checkout: vi.fn(),
}));

vi.mock("../api/order-api", () => api);
// The header has its own tests; here it would only add a second cart read to every assertion.
vi.mock("./customer-shell", () => ({ CustomerShell: ({ children }: { children: ReactNode }) => <div>{children}</div> }));

import { CartScreen } from "./cart-screen";

/** The Intl currency format separates the symbol with a no-break space. */
const plain = (text: string | null) => (text ?? "").replace(/\s/g, " ");

beforeEach(() => {
  vi.clearAllMocks();
  api.getCart.mockResolvedValue(cart());
});

function priceChanged(overrides: Record<string, unknown> = {}) {
  return new ApiError(409, {
    code: "PRICE_CHANGED",
    details: {
      currentTotalMinor: 2800,
      currentCartVersion: 4,
      currentPriceFingerprint: "b".repeat(64),
      acknowledgementRequired: true,
      priceChanges: [
        { cartItemId: "line-1", productId: "product-1", component: "PRODUCT_PRICE", name: "Izgara Köfte", previous: 1300, current: 1400 },
      ],
      cart: cart({ version: 4, items: [cartItem({ unitGrossMinor: 1400, lineGrossMinor: 2800, priceChanged: true })] }),
      ...overrides,
    },
  });
}

async function orderNow() {
  fireEvent.click(await screen.findByRole("button", { name: "Siparişi ver" }));
}

describe("CartScreen — reading the cart", () => {
  it("shows the lines and the server's total, never a calculated one", async () => {
    renderWithIntl(<CartScreen />);

    expect(await screen.findByRole("heading", { name: "Izgara Köfte" })).toBeInTheDocument();
    expect(plain(screen.getByText(/Birim fiyat/).textContent)).toBe("Birim fiyat: ₺13,00");
    const summary = screen.getByRole("region", { name: "Özet" });
    expect(plain(within(summary).getByText("Toplam").nextSibling?.textContent ?? "")).toBe("₺26,00");
    expect(plain(within(summary).getByText("Bunun KDV tutarı").nextSibling?.textContent ?? "")).toBe("₺2,36");
    expect(within(summary).getByText(/tahmindir/)).toBeInTheDocument();
  });

  it("shows removed ingredients, extras and the note of a line", async () => {
    api.getCart.mockResolvedValue(
      cart({
        items: [
          cartItem({
            removedIngredients: [{ ingredientId: "i1", name: "Soğan" }],
            extras: [
              { ingredientId: "e1", name: "Peynir", quantity: 2, unitPriceMinor: 200 },
              { ingredientId: "e2", name: "Sos", quantity: 1 },
            ],
            note: "iyi pişmiş",
          }),
        ],
      }),
    );
    renderWithIntl(<CartScreen />);

    expect(await screen.findByText("Çıkarılan: Soğan")).toBeInTheDocument();
    expect(screen.getByText("Eklenen: 2 × Peynir, Sos")).toBeInTheDocument();
    expect(screen.getByText("Not: iyi pişmiş")).toBeInTheDocument();
  });

  it("shows an empty cart with the way back to the menu", async () => {
    api.getCart.mockResolvedValue(emptyCart());
    renderWithIntl(<CartScreen />);

    expect(await screen.findByText("Sepetin boş")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Menüye git" })).toHaveAttribute("href", "/menu");
    expect(screen.queryByRole("button", { name: "Siparişi ver" })).not.toBeInTheDocument();
  });

  it("tells a customer whose session ended to scan again, and shows no cart", async () => {
    api.getCart.mockRejectedValue(new ApiError(401));
    renderWithIntl(<CartScreen />);

    expect(await screen.findByText("Masa oturumun sona erdi")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Siparişi ver" })).not.toBeInTheDocument();
  });

  it("offers a retry when the cart cannot be loaded, and loads it then", async () => {
    api.getCart.mockRejectedValueOnce(new ApiError(503, { code: "DEPENDENCY_UNAVAILABLE" })).mockResolvedValue(cart());
    renderWithIntl(<CartScreen />);

    expect(await screen.findByText(/Sipariş sistemi şu an yanıt vermiyor/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tekrar dene" }));

    expect(await screen.findByRole("heading", { name: "Izgara Köfte" })).toBeInTheDocument();
  });
});

describe("CartScreen — changing the cart", () => {
  it("sets a quantity against the cart version on screen and shows the server's answer", async () => {
    api.setCartItemQuantity.mockResolvedValue(
      cart({ version: 4, items: [cartItem({ quantity: 3, lineGrossMinor: 3900 })], totals: { grossMinor: 3900, netMinor: 3545, vatMinor: 355 } }),
    );
    renderWithIntl(<CartScreen />);

    fireEvent.click(await screen.findByRole("button", { name: "Izgara Köfte adedini artır" }));

    await waitFor(() => expect(api.setCartItemQuantity).toHaveBeenCalledWith("line-1", 3, 3));
    expect(await screen.findByLabelText("Izgara Köfte adedi")).toHaveTextContent("3");
    expect(plain(screen.getByText("Toplam").nextSibling?.textContent ?? "")).toBe("₺39,00");
  });

  it("does not let the quantity go below one; removing is its own action", async () => {
    api.getCart.mockResolvedValue(cart({ items: [cartItem({ quantity: 1 })] }));
    renderWithIntl(<CartScreen />);

    expect(await screen.findByRole("button", { name: "Izgara Köfte adedini azalt" })).toBeDisabled();
  });

  it("removes a line with the cart version", async () => {
    api.removeCartItem.mockResolvedValue(emptyCart());
    renderWithIntl(<CartScreen />);

    fireEvent.click(await screen.findByRole("button", { name: "Izgara Köfte ürününü sepetten çıkar" }));

    await waitFor(() => expect(api.removeCartItem).toHaveBeenCalledWith("line-1", 3));
    expect(await screen.findByText("Sepetin boş")).toBeInTheDocument();
  });

  it("asks twice before emptying the cart, and keeps it when the customer backs out", async () => {
    api.clearCart.mockResolvedValue(emptyCart());
    renderWithIntl(<CartScreen />);

    fireEvent.click(await screen.findByRole("button", { name: "Sepeti boşalt" }));
    fireEvent.click(screen.getByRole("button", { name: "Vazgeç" }));
    expect(api.clearCart).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Sepeti boşalt" }));
    fireEvent.click(screen.getByRole("button", { name: "Evet, sepeti boşalt" }));

    await waitFor(() => expect(api.clearCart).toHaveBeenCalledWith(3));
    expect(await screen.findByText("Sepetin boş")).toBeInTheDocument();
  });

  it("reloads the cart and says it changed when another device changed it first", async () => {
    api.setCartItemQuantity.mockRejectedValue(new ApiError(409, { code: "CART_VERSION_CONFLICT" }));
    api.getCart
      .mockResolvedValueOnce(cart())
      .mockResolvedValueOnce(cart({ version: 5, items: [cartItem({ quantity: 7, lineGrossMinor: 9100 })] }));
    renderWithIntl(<CartScreen />);

    fireEvent.click(await screen.findByRole("button", { name: "Izgara Köfte adedini artır" }));

    expect(await screen.findByText(/Sepetin başka bir yerden değişti/)).toBeInTheDocument();
    expect(await screen.findByLabelText("Izgara Köfte adedi")).toHaveTextContent("7");
  });

  it("explains a refused change and keeps the cart when the service is unreachable", async () => {
    api.setCartItemQuantity.mockRejectedValue(new ApiError(0));
    renderWithIntl(<CartScreen />);

    fireEvent.click(await screen.findByRole("button", { name: "Izgara Köfte adedini artır" }));

    expect(await screen.findByText(/Sunucuya ulaşılamıyor/)).toBeInTheDocument();
    expect(screen.getByLabelText("Izgara Köfte adedi")).toHaveTextContent("2");
    expect(api.getCart).toHaveBeenCalledTimes(1);
  });

  it("ends in the session-ended screen when a change finds the session gone", async () => {
    api.setCartItemQuantity.mockRejectedValue(new ApiError(401));
    renderWithIntl(<CartScreen />);

    fireEvent.click(await screen.findByRole("button", { name: "Izgara Köfte adedini artır" }));

    expect(await screen.findByText("Masa oturumun sona erdi")).toBeInTheDocument();
  });
});

describe("CartScreen — what blocks ordering", () => {
  it("turns the order button off and says why when a product cannot be ordered", async () => {
    api.getCart.mockResolvedValue(cart({ items: [cartItem({ available: false })] }));
    renderWithIntl(<CartScreen />);

    expect(await screen.findByText(/Bu ürün şu an sipariş edilemiyor/)).toBeInTheDocument();
    expect(screen.getByText(/bazı ürünler şu an sipariş edilemiyor/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Siparişi ver" })).toBeDisabled();
  });

  it("turns the order button off when the table session is not active", async () => {
    api.getCart.mockResolvedValue(cart({ sessionActive: false }));
    renderWithIntl(<CartScreen />);

    expect(await screen.findByText(/Masa oturumun aktif değil/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Siparişi ver" })).toBeDisabled();
  });

  it("turns the order button off when a price is unknown", async () => {
    api.getCart.mockResolvedValue(cart({ items: [cartItem({ unitGrossMinor: null, lineGrossMinor: null })] }));
    renderWithIntl(<CartScreen />);

    expect(await screen.findByText("Fiyat belirsiz")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Siparişi ver" })).toBeDisabled();
  });

  it("warns about a changed price on its line", async () => {
    api.getCart.mockResolvedValue(cart({ items: [cartItem({ priceChanged: true })] }));
    renderWithIntl(<CartScreen />);

    expect(await screen.findByText(/Fiyatı değişti/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Siparişi ver" })).toBeEnabled();
  });
});

describe("CartScreen — placing the order", () => {
  it("orders exactly the cart on screen and shows the server's confirmation", async () => {
    api.checkout.mockResolvedValue(placedOrder());
    renderWithIntl(<CartScreen />);

    await orderNow();

    await waitFor(() => expect(api.checkout).toHaveBeenCalledTimes(1));
    const [input, key] = api.checkout.mock.calls[0];
    expect(input).toEqual({
      expectedCartVersion: 3,
      expectedTotalMinor: 2600,
      note: undefined,
      expectedPriceFingerprint: "a".repeat(64),
    });
    expect(key).toMatch(/^[0-9a-f-]{36}$/);
    const confirmation = await screen.findByRole("heading", { name: "Siparişin alındı" });
    expect(within(confirmation).getByRole("status")).toHaveTextContent("Siparişin alındı");
    expect(screen.getByText(/ORD-000007/)).toBeInTheDocument();
    expect(plain(screen.getByText("Sipariş tutarı").nextSibling?.textContent ?? "")).toBe("₺26,00");
    expect(screen.getByRole("link", { name: "Siparişi takip et" })).toHaveAttribute(
      "href",
      "/table/orders/11111111-1111-4111-8111-111111111111",
    );
  });

  it("sends the note trimmed, and none when it is blank", async () => {
    api.checkout.mockResolvedValue(placedOrder());
    renderWithIntl(<CartScreen />);

    fireEvent.change(await screen.findByLabelText("Sipariş notu (isteğe bağlı)"), { target: { value: "  kapıya yakın masa  " } });
    await orderNow();

    await waitFor(() => expect(api.checkout).toHaveBeenCalled());
    expect(api.checkout.mock.calls[0][0].note).toBe("kapıya yakın masa");
  });

  it("does not send a second request while the first is on its way", async () => {
    let resolve: (order: unknown) => void = () => undefined;
    api.checkout.mockReturnValue(new Promise((done) => (resolve = done)));
    renderWithIntl(<CartScreen />);

    const button = await screen.findByRole("button", { name: "Siparişi ver" });
    fireEvent.click(button);
    fireEvent.click(button);

    expect(await screen.findByRole("button", { name: "Sipariş gönderiliyor…" })).toBeDisabled();
    expect(api.checkout).toHaveBeenCalledTimes(1);
    resolve(placedOrder());
    expect(await screen.findByText("Siparişin alındı")).toBeInTheDocument();
  });

  it("shows a definite refusal and uses a new key for the next attempt", async () => {
    api.checkout.mockRejectedValueOnce(new ApiError(409, { code: "PRODUCT_UNAVAILABLE" })).mockResolvedValueOnce(placedOrder());
    renderWithIntl(<CartScreen />);

    await orderNow();
    expect(await screen.findByText(/Bu ürün şu an sipariş edilemiyor\. Sepetini kontrol et/)).toBeInTheDocument();
    expect(screen.queryByText("Siparişin sonucunu öğrenemedik")).not.toBeInTheDocument();

    await orderNow();
    await waitFor(() => expect(api.checkout).toHaveBeenCalledTimes(2));
    expect(api.checkout.mock.calls[1][1]).not.toBe(api.checkout.mock.calls[0][1]);
  });

  it("tells a rate-limited customer how long to wait", async () => {
    api.checkout.mockRejectedValue(new ApiError(429, { code: "RATE_LIMIT_EXCEEDED", retryAfterSeconds: 12 }));
    renderWithIntl(<CartScreen />);

    await orderNow();

    expect(await screen.findByText("Çok fazla istek gönderdin. 12 saniye sonra tekrar dene.")).toBeInTheDocument();
  });
});

describe("CartScreen — an order whose result is unknown", () => {
  it("never claims failure, locks the cart, and retries with the very same key and request", async () => {
    api.checkout.mockRejectedValueOnce(new ApiError(0)).mockResolvedValueOnce(placedOrder());
    renderWithIntl(<CartScreen />);

    fireEvent.change(await screen.findByLabelText("Sipariş notu (isteğe bağlı)"), { target: { value: "ekstra sos" } });
    await orderNow();

    expect(await screen.findByText("Siparişin sonucunu öğrenemedik")).toBeInTheDocument();
    expect(screen.getByText(/Tekrar denemen güvenli/)).toBeInTheDocument();
    // Nothing may change the request now: the note and the cart are locked.
    expect(screen.getByLabelText("Sipariş notu (isteğe bağlı)")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Izgara Köfte adedini artır" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Sepeti boşalt" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "Siparişlerime bak" })).toHaveAttribute("href", "/table/orders");

    fireEvent.click(screen.getByRole("button", { name: "Tekrar dene" }));

    expect(await screen.findByText("Siparişin alındı")).toBeInTheDocument();
    expect(api.checkout).toHaveBeenCalledTimes(2);
    const [first, second] = api.checkout.mock.calls;
    expect(second[0]).toEqual(first[0]);
    expect(second[1]).toBe(first[1]);
  });

  it("treats a server error as unknown too", async () => {
    api.checkout.mockRejectedValue(new ApiError(500, { code: "INTERNAL_ERROR" }));
    renderWithIntl(<CartScreen />);

    await orderNow();

    expect(await screen.findByText("Siparişin sonucunu öğrenemedik")).toBeInTheDocument();
  });
});

describe("CartScreen — a changed price", () => {
  it("orders nothing, names the change and the new total, and waits for the customer", async () => {
    api.checkout.mockRejectedValue(priceChanged());
    renderWithIntl(<CartScreen />);

    await orderNow();

    const review = await screen.findByRole("region", { name: "Fiyatlar değişti" });
    expect(within(review).getByText(/Henüz sipariş verilmedi/)).toBeInTheDocument();
    expect(plain(within(review).getByText(/Izgara Köfte:/).textContent)).toBe("Izgara Köfte: ₺13,00 → ₺14,00");
    expect(plain(within(review).getByText("Yeni toplam").nextSibling?.textContent ?? "")).toBe("₺28,00");
    expect(api.checkout).toHaveBeenCalledTimes(1);
    // The cart on screen is now the server's current one, with its own version.
    expect(screen.getByText(/Fiyatı değişti/)).toBeInTheDocument();
  });

  it("orders against the server's current cart only after an explicit acceptance", async () => {
    api.checkout.mockRejectedValueOnce(priceChanged()).mockResolvedValueOnce(placedOrder({ amounts: { netMinor: 2545, vatMinor: 255, grossMinor: 2800 } }));
    renderWithIntl(<CartScreen />);

    await orderNow();
    fireEvent.click(await screen.findByRole("button", { name: "Yeni fiyatları kabul ediyorum, siparişi ver" }));

    expect(await screen.findByText("Siparişin alındı")).toBeInTheDocument();
    expect(api.checkout.mock.calls[1][0]).toEqual({
      expectedCartVersion: 4,
      expectedTotalMinor: 2800,
      note: undefined,
      expectedPriceFingerprint: "b".repeat(64),
      acknowledgePriceChanges: true,
    });
    expect(plain(screen.getByText("Sipariş tutarı").nextSibling?.textContent ?? "")).toBe("₺28,00");
  });

  it("describes extra and tax changes, and unknown prices, in words", async () => {
    api.checkout.mockRejectedValue(
      priceChanged({
        priceChanges: [
          { cartItemId: "line-1", productId: "product-1", component: "EXTRA_PRICE", name: "Peynir", previous: 200, current: null },
          { cartItemId: "line-1", productId: "product-1", component: "TAX_RATE", name: null, previous: 1000, current: 2000 },
          { cartItemId: "line-1", productId: "product-1", component: "PRICE_VERSION", name: null, previous: null, current: null },
        ],
      }),
    );
    renderWithIntl(<CartScreen />);

    await orderNow();

    const review = await screen.findByRole("region", { name: "Fiyatlar değişti" });
    expect(plain(within(review).getByText(/Peynir/).textContent)).toBe("Peynir (ek): ₺2,00 → belirsiz");
    expect(within(review).getByText("Izgara Köfte için vergi oranı değişti")).toBeInTheDocument();
    expect(within(review).getByText("Izgara Köfte için fiyat bilgisi değişti")).toBeInTheDocument();
  });

  it("returns to the cart without ordering when the customer declines", async () => {
    api.checkout.mockRejectedValue(priceChanged());
    renderWithIntl(<CartScreen />);

    await orderNow();
    fireEvent.click(await screen.findByRole("button", { name: "Siparişi vermekten vazgeç" }));

    expect(await screen.findByRole("button", { name: "Siparişi ver" })).toBeEnabled();
    expect(api.checkout).toHaveBeenCalledTimes(1);
  });

  it("falls back to a plain message when the details of the refusal are unusable", async () => {
    api.checkout.mockRejectedValue(new ApiError(409, { code: "PRICE_CHANGED", details: { currentTotalMinor: "x" } }));
    renderWithIntl(<CartScreen />);

    await orderNow();

    expect(await screen.findByText("Fiyatlar değişti. Yeni fiyatları gözden geçir.")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Fiyatlar değişti" })).not.toBeInTheDocument();
  });
});
