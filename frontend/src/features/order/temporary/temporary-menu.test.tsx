import { fireEvent, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@test/render-with-intl";
import { ApiError } from "@/shared/lib/api";

const api = vi.hoisted(() => ({ listMenuProducts: vi.fn() }));

vi.mock("./menu-api", () => api);
vi.mock("../components/customer-shell", () => ({ CustomerShell: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock("../components/add-to-cart-button", () => ({
  AddToCartButton: ({ productId, productName, disabled }: { productId: string; productName: string; disabled?: boolean }) => (
    <button disabled={disabled} data-product={productId}>
      ekle {productName}
    </button>
  ),
}));

import { RESTAURANT_KEY } from "./table-entry";
import { TemporaryMenu } from "./temporary-menu";

const product = (overrides = {}) => ({
  id: "p-1",
  name: "Izgara Köfte",
  summary: "Pilav ile",
  basePrice: 13,
  currency: "TRY",
  availability: "AVAILABLE",
  canOrder: true,
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  sessionStorage.setItem(RESTAURANT_KEY, "rest-1");
  api.listMenuProducts.mockResolvedValue([product()]);
});

describe("TemporaryMenu", () => {
  it("says it is temporary and lists the public menu of the guest's restaurant", async () => {
    renderWithIntl(<TemporaryMenu />);

    expect(screen.getByRole("note")).toHaveTextContent(/Geçici menü/);
    expect(await screen.findByRole("heading", { name: "Izgara Köfte" })).toBeInTheDocument();
    expect(api.listMenuProducts).toHaveBeenCalledWith("rest-1");
    expect((screen.getByText(/13,00/).textContent ?? "").replace(/\s/g, " ")).toBe("₺13,00");
    expect(screen.getByText("Pilav ile")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ekle Izgara Köfte" })).toHaveAttribute("data-product", "p-1");
  });

  it("does not let a product that cannot be ordered be added", async () => {
    api.listMenuProducts.mockResolvedValue([product({ canOrder: false, availability: "OUT_OF_STOCK" })]);
    renderWithIntl(<TemporaryMenu />);

    expect(await screen.findByText("Şu an sipariş edilemiyor")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ekle Izgara Köfte" })).toBeDisabled();
  });

  it("shows an unknown price as unknown, never as zero", async () => {
    api.listMenuProducts.mockResolvedValue([product({ basePrice: null, currency: null })]);
    renderWithIntl(<TemporaryMenu />);

    expect(await screen.findByText("Fiyat belirsiz")).toBeInTheDocument();
  });

  it("copes with a currency the browser does not know and a product without a summary", async () => {
    api.listMenuProducts.mockResolvedValue([product({ currency: "NOT-A-CODE", summary: null })]);
    renderWithIntl(<TemporaryMenu />);

    expect(await screen.findByText("13 NOT-A-CODE")).toBeInTheDocument();
    expect(screen.queryByText("Pilav ile")).not.toBeInTheDocument();
  });

  it("says when the menu has no products", async () => {
    api.listMenuProducts.mockResolvedValue([]);
    renderWithIntl(<TemporaryMenu />);

    expect(await screen.findByText("Menüde şu an ürün yok.")).toBeInTheDocument();
  });

  it("asks to scan the QR code first when no table session was opened here", async () => {
    sessionStorage.clear();
    renderWithIntl(<TemporaryMenu />);

    expect(await screen.findByText("Önce masandaki QR kodu okut.")).toBeInTheDocument();
    expect(api.listMenuProducts).not.toHaveBeenCalled();
  });

  it.each([404, 401])("treats a %i from the public menu as an ended session", async (status) => {
    api.listMenuProducts.mockRejectedValue(new ApiError(status));
    renderWithIntl(<TemporaryMenu />);

    expect(await screen.findByText(/Masa oturumun sona erdi/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tekrar dene" })).not.toBeInTheDocument();
  });

  it("offers a retry when the menu is unavailable", async () => {
    api.listMenuProducts.mockRejectedValueOnce(new ApiError(503));
    renderWithIntl(<TemporaryMenu />);

    expect(await screen.findByText(/Menü şu an alınamıyor/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tekrar dene" }));

    expect(await screen.findByRole("heading", { name: "Izgara Köfte" })).toBeInTheDocument();
  });
});
