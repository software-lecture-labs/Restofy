import { Suspense, type ReactElement } from "react";
import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { emptyCart } from "@test/order-fixtures";
import { renderMenu } from "@/features/menu/testing/render-menu";

vi.mock("@/shared/lib/theme/actions", () => ({ setTheme: vi.fn() }));
vi.mock("@/shared/lib/i18n/actions", () => ({ setLocale: vi.fn() }));
vi.mock("@/features/order/api/order-api", () => ({ getCart: vi.fn().mockResolvedValue(emptyCart()) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/menu/r1",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/features/menu/api/menu-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/menu/api/menu-api")>()),
  fetchCategories: vi.fn().mockResolvedValue({ categories: [] }),
  fetchProducts: vi.fn().mockResolvedValue({ items: [], page: 0, size: 12, totalElements: 0, totalPages: 0 }),
  fetchProduct: vi.fn().mockReturnValue(new Promise(() => {})),
}));

import MenuPage from "./page";
import ProductPage from "./products/[productId]/page";

async function resolveContent(boundary: ReactElement) {
  expect(boundary.type).toBe(Suspense);
  const child = (boundary.props as { children: ReactElement }).children;
  const component = child.type as (props: unknown) => Promise<ReactElement>;
  return component(child.props);
}

const wrap = (ui: React.ReactElement) => renderMenu(ui);

describe("customer menu pages", () => {
  it.each([MenuPage, ProductPage])("defers unresolved URL params beneath Suspense", (Page) => {
    let read = false;
    const params = { then() { read = true; } };
    const boundary = Page({ params } as never);
    expect(boundary.type).toBe(Suspense);
    expect(read).toBe(false);
  });
  it("renders the menu inside the page frame with a skip link and main landmark", async () => {
    wrap(await resolveContent(MenuPage({ params: Promise.resolve({ restaurantRef: "r1" }) } as never)));
    expect(await screen.findByRole("main")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "İçeriğe geç" })).toHaveAttribute("href", "#main");
    expect(await screen.findByText("Menü henüz hazır değil")).toBeInTheDocument();
  });

  it("puts cart and orders in the product page header and offers a way back to the menu", async () => {
    const restaurantRef = "11111111-1111-4111-8111-111111111111";
    wrap(await resolveContent(ProductPage({ params: Promise.resolve({ restaurantRef, productId: "p1" }) } as never)));
    const back = await screen.findByRole("link", { name: /Menüye dön/ });
    expect(back).toHaveAttribute("href", `/menu/${restaurantRef}`);
    const header = within(screen.getByRole("banner"));
    expect(header.getByRole("link", { name: "Sepet" })).toHaveAttribute("href", `/table/cart?menu=${restaurantRef}`);
    expect(header.getByRole("link", { name: "Siparişlerim" })).toHaveAttribute("href", `/table/orders?menu=${restaurantRef}`);
  });
});
