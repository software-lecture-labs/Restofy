import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/lib/api";
import { detail } from "../testing/fixtures";
import { renderMenu } from "../testing/render-menu";

vi.mock("../api/menu-api", () => ({ fetchProduct: vi.fn() }));
vi.mock("@/shared/lib/theme/actions", () => ({ setTheme: vi.fn() }));

import { fetchProduct } from "../api/menu-api";
import { ProductDetailScreen } from "./product-detail-screen";

const mocked = vi.mocked(fetchProduct);

function show() {
  return renderMenu(<ProductDetailScreen restaurantRef="r" productId="p1" />);
}

beforeEach(() => {
  mocked.mockReset();
});

describe("ProductDetailScreen", () => {
  it("shows a loading state first", () => {
    mocked.mockReturnValue(new Promise(() => {}));
    show();
    expect(screen.getByRole("status", { name: "Menü yükleniyor" })).toBeInTheDocument();
  });

  it("shows every field the Menu sent", async () => {
    mocked.mockResolvedValue(detail());
    show();
    expect(await screen.findByRole("heading", { level: 1, name: "Izgara Köfte" })).toBeInTheDocument();
    expect(screen.getByText("Dana kıymadan, közde pişirilir.")).toBeInTheDocument();
    expect(screen.getByText("Dana kıyma, soğan, tuz")).toBeInTheDocument();
    expect(screen.getByText("640 kcal")).toBeInTheDocument();
    expect(screen.getByText("300 g")).toBeInTheDocument();
    expect(screen.getByText("15 dk")).toBeInTheDocument();
    expect(screen.getByText("Ekstra pilav")).toBeInTheDocument();
    expect(screen.getByText(/\+.*30,00/)).toBeInTheDocument();
    expect(screen.getByText("Ek ücret yok")).toBeInTheDocument();
    expect(screen.getByText("Soğan")).toBeInTheDocument();
    expect(screen.getByText(/Ortalama 4,5/)).toBeInTheDocument();
    expect(screen.getByText(/KDV dahil/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Menüye dön/ })).toHaveAttribute("href", "/menu/r");
  });

  it("shows nothing for fields the Menu left empty", async () => {
    mocked.mockResolvedValue(
      detail({
        description: null,
        ingredientsText: null,
        calories: null,
        weightGrams: null,
        estimatedPrepMinutes: null,
        includedIngredients: [],
        extras: [],
        rating: { status: "NOT_RATED", averageRating: null, ratingCount: null },
        imageUrl: null,
      }),
    );
    show();
    await screen.findByRole("heading", { level: 1 });
    for (const title of ["Açıklama", "İçindekiler", "Ürünle birlikte gelenler", "Ekstra seçenekler", "Ürün bilgileri"]) {
      expect(screen.queryByRole("heading", { name: title })).not.toBeInTheDocument();
    }
    expect(screen.queryByText(/Ortalama/)).not.toBeInTheDocument();
  });

  it("does not present a closed product as orderable", async () => {
    mocked.mockResolvedValue(detail({ availability: "OUT_OF_STOCK", canOrder: false }));
    show();
    expect(await screen.findByText("Tükendi")).toBeInTheDocument();
  });

  it("explains a 404 without claiming which cause it was", async () => {
    mocked.mockRejectedValue(new ApiError(404));
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent("Ürün bulunamadı");
    expect(screen.getAllByRole("link", { name: /Menüye dön/ }).length).toBeGreaterThan(0);
  });

  it("offers a retry for a connection error and reloads", async () => {
    mocked.mockRejectedValueOnce(new ApiError(0)).mockResolvedValueOnce(detail());
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent("Bağlantı kurulamadı");
    fireEvent.click(screen.getByRole("button", { name: "Tekrar dene" }));
    await waitFor(() => expect(screen.getByRole("heading", { level: 1, name: "Izgara Köfte" })).toBeInTheDocument());
    expect(mocked).toHaveBeenCalledTimes(2);
  });

  it("says the restaurant cannot be verified on a 503", async () => {
    mocked.mockRejectedValue(new ApiError(503));
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent("Restoran şu an doğrulanamıyor");
  });
});

it.each([["tr", "Henüz değerlendirme yok"], ["en", "No ratings yet"]])("shows the unrated message in %s", async (locale, message) => {
  mocked.mockResolvedValue(detail({ rating: { status: "NOT_RATED", averageRating: null, ratingCount: 0 } }));
  renderMenu(<ProductDetailScreen restaurantRef="r" productId="p1" />, locale as "tr" | "en");
  expect(await screen.findByText(message)).toBeInTheDocument();
});
