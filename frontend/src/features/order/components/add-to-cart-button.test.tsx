import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@test/render-with-intl";
import { cart, cartItem } from "@test/order-fixtures";
import { ApiError } from "@/shared/lib/api";
import { onCartCount } from "../model/cart-events";

const api = vi.hoisted(() => ({ addCartItem: vi.fn() }));
vi.mock("../api/order-api", () => api);

import { AddToCartButton } from "./add-to-cart-button";

const NAME = "Sepete ekle";
const button = () => screen.getByRole("button", { name: "Izgara Köfte ürününü sepete ekle" });

function renderButton(props: Partial<React.ComponentProps<typeof AddToCartButton>> = {}) {
  return renderWithIntl(<AddToCartButton productId="product-1" productName="Izgara Köfte" {...props} />);
}

beforeEach(() => {
  vi.clearAllMocks();
  api.addCartItem.mockResolvedValue(cart({ items: [cartItem({ quantity: 2 }), cartItem({ cartItemId: "l2", quantity: 1 })] }));
});

describe("AddToCartButton", () => {
  it("sends the product id and a quantity only, under an idempotency key", async () => {
    renderButton();
    const announcement = screen.getByRole("status");
    expect(announcement).toBeEmptyDOMElement();

    fireEvent.click(button());

    await waitFor(() => expect(api.addCartItem).toHaveBeenCalledTimes(1));
    const [input, key] = api.addCartItem.mock.calls[0];
    expect(input).toEqual({ productId: "product-1", quantity: 1 });
    expect(key).toMatch(/^[0-9a-f-]{36}$/);
    expect(await screen.findByText("Izgara Köfte sepete eklendi.")).toBe(announcement);
  });

  it("passes the customer's choices (ids, never prices) and a quantity along", async () => {
    renderButton({
      quantity: 3,
      customization: { removedIngredientIds: ["i1"], extras: [{ ingredientId: "e1", quantity: 2 }], note: "az pişmiş" },
    });

    fireEvent.click(button());

    await waitFor(() => expect(api.addCartItem).toHaveBeenCalled());
    expect(api.addCartItem.mock.calls[0][0]).toEqual({
      productId: "product-1",
      quantity: 3,
      removedIngredientIds: ["i1"],
      extras: [{ ingredientId: "e1", quantity: 2 }],
      note: "az pişmiş",
    });
  });

  it("announces the new number of units so the cart badge follows", async () => {
    const counts: number[] = [];
    onCartCount((count) => counts.push(count));
    renderButton();

    fireEvent.click(button());

    await waitFor(() => expect(counts).toEqual([3]));
  });

  it("does not send a second request while the first is on its way", async () => {
    api.addCartItem.mockReturnValue(new Promise(() => undefined));
    renderButton();

    fireEvent.click(button());
    fireEvent.click(button());

    expect(await screen.findByRole("button", { name: "Izgara Köfte ürününü sepete ekle" })).toBeDisabled();
    expect(screen.getByText("Ekleniyor…")).toBeInTheDocument();
    expect(api.addCartItem).toHaveBeenCalledTimes(1);
  });

  it("uses a new key for every deliberate addition", async () => {
    renderButton();

    fireEvent.click(button());
    await screen.findByText("Izgara Köfte sepete eklendi.");
    fireEvent.click(button());
    await waitFor(() => expect(api.addCartItem).toHaveBeenCalledTimes(2));

    expect(api.addCartItem.mock.calls[1][1]).not.toBe(api.addCartItem.mock.calls[0][1]);
  });

  it("keeps the key after a lost answer, so pressing again cannot add the product twice", async () => {
    api.addCartItem.mockRejectedValueOnce(new ApiError(0));
    renderButton();

    fireEvent.click(button());
    expect(await screen.findByText(/Sunucuya ulaşılamıyor/)).toBeInTheDocument();
    fireEvent.click(button());

    expect(await screen.findByText("Izgara Köfte sepete eklendi.")).toBeInTheDocument();
    expect(api.addCartItem.mock.calls[1][1]).toBe(api.addCartItem.mock.calls[0][1]);
  });

  it("explains a refusal and uses a new key afterwards", async () => {
    api.addCartItem.mockRejectedValueOnce(new ApiError(409, { code: "PRODUCT_UNAVAILABLE" }));
    renderButton();

    fireEvent.click(button());
    expect(await screen.findByText(/Bu ürün şu an sipariş edilemiyor/)).toBeInTheDocument();
    expect(screen.queryByText("Izgara Köfte sepete eklendi.")).not.toBeInTheDocument();
    fireEvent.click(button());
    await waitFor(() => expect(api.addCartItem).toHaveBeenCalledTimes(2));

    expect(api.addCartItem.mock.calls[1][1]).not.toBe(api.addCartItem.mock.calls[0][1]);
  });

  it("can be switched off by the menu", () => {
    renderButton({ disabled: true });
    expect(button()).toBeDisabled();
    expect(screen.getByText(NAME)).toBeInTheDocument();
  });
});
