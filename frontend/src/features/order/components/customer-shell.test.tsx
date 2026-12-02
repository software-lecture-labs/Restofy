import { act, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@test/render-with-intl";
import { cart, cartItem, emptyCart } from "@test/order-fixtures";
import { ApiError } from "@/shared/lib/api";
import tr from "@/shared/lib/i18n/messages/tr.json";
import { announceCartCount } from "../model/cart-events";

const api = vi.hoisted(() => ({ getCart: vi.fn() }));
const navigation = vi.hoisted(() => ({ pathname: "/menu", menu: "" }));

vi.mock("../api/order-api", () => api);
vi.mock("next/navigation", () => ({ usePathname: () => navigation.pathname, useRouter: () => ({ refresh: vi.fn() }), useSearchParams: () => new URLSearchParams({ menu: navigation.menu }) }));
vi.mock("@/shared/lib/i18n/actions", () => ({ setLocale: vi.fn() }));

import { CartLink } from "./cart-link";
import { CustomerRouteScope } from "./customer-route-scope";
import { CustomerShell } from "./customer-shell";

beforeEach(() => {
  vi.clearAllMocks();
  navigation.pathname = "/menu";
  navigation.menu = "";
  api.getCart.mockResolvedValue(emptyCart());
});

describe("CustomerShell", () => {
  it("offers a skip link, the three destinations and the content", async () => {
    renderWithIntl(
      <CustomerShell>
        <p>içerik</p>
      </CustomerShell>,
    );

    expect(screen.getByRole("link", { name: "İçeriğe geç" })).toHaveAttribute("href", "#content");
    const nav = screen.getByRole("navigation", { name: "Müşteri menüsü" });
    expect(nav.querySelector('a[href="/menu"]')).not.toBeNull();
    expect(nav.querySelector('a[href="/table/cart"]')).not.toBeNull();
    expect(nav.querySelector('a[href="/table/orders"]')).not.toBeNull();
    expect(screen.getByRole("button", { name: "Dil: English" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: tr.theme.toggle })).not.toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveTextContent("içerik");
    await screen.findByRole("link", { name: "Sepet" });
  });

  it("keeps the restaurant menu in navigation after opening an Order page", () => {
    const restaurant = "11111111-1111-4111-8111-111111111111";
    navigation.menu = restaurant;
    navigation.pathname = "/table/orders";
    renderWithIntl(<CustomerRouteScope><CustomerShell>x</CustomerShell></CustomerRouteScope>);

    expect(screen.getByRole("link", { name: "Menü" })).toHaveAttribute("href", `/menu/${restaurant}`);
    expect(screen.getByRole("link", { name: "Sepet" })).toHaveAttribute("href", `/table/cart?menu=${restaurant}`);
    expect(screen.getByRole("link", { name: "Siparişlerim" })).toHaveAttribute("aria-current", "page");
  });

  it.each([
    ["/menu", "Menü"],
    ["/table/cart", "Sepet"],
    ["/table/orders", "Siparişlerim"],
    ["/table/orders/11111111-1111-4111-8111-111111111111", "Siparişlerim"],
  ])("marks the current page (%s) as current", async (pathname, name) => {
    navigation.pathname = pathname;
    renderWithIntl(<CustomerShell>x</CustomerShell>);

    await screen.findByRole("link", { name: "Sepet" });
    const current = screen.getAllByRole("link").filter((link) => link.getAttribute("aria-current") === "page");
    expect(current.map((link) => link.textContent)).toEqual([name]);
  });
});

describe("CartLink", () => {
  it("shows the number of units in the cart and says so to a screen reader", async () => {
    api.getCart.mockResolvedValue(cart({ items: [cartItem({ quantity: 2 }), cartItem({ cartItemId: "l2", quantity: 3 })] }));
    renderWithIntl(<CartLink />);

    expect(await screen.findByRole("link", { name: "Sepet, 5 ürün" })).toHaveAttribute("href", "/table/cart");
  });

  it("shows no number for an empty cart", async () => {
    renderWithIntl(<CartLink />);

    expect(await screen.findByRole("link", { name: "Sepet" })).toHaveTextContent(/^Sepet$/);
  });

  it("follows the changes the cart announces", async () => {
    renderWithIntl(<CartLink />);
    await screen.findByRole("link", { name: "Sepet" });

    act(() => announceCartCount(4));

    expect(await screen.findByRole("link", { name: "Sepet, 4 ürün" })).toBeInTheDocument();
  });

  it("shows no number, and no error, when the cart cannot be read", async () => {
    api.getCart.mockRejectedValue(new ApiError(401));
    renderWithIntl(<CartLink />);

    expect(await screen.findByRole("link", { name: "Sepet" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
