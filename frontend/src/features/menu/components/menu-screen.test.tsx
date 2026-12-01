import { act, fireEvent, screen, waitFor, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/lib/api";
import { card } from "../testing/fixtures";
import { renderMenu } from "../testing/render-menu";
import type { ProductPage } from "../model/types";

const replace = vi.fn();
let search = "";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, refresh: vi.fn() }),
  usePathname: () => "/menu/r",
  useSearchParams: () => new URLSearchParams(search),
}));
vi.mock("../api/guest-session", () => ({ noteGuestActivity: vi.fn() }));
vi.mock("../api/menu-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/menu-api")>()),
  fetchCategories: vi.fn(),
  fetchProducts: vi.fn(),
}));

import { noteGuestActivity } from "../api/guest-session";
import { fetchCategories, fetchProducts } from "../api/menu-api";
import { useProductList } from "../hooks/use-product-list";
import { MenuScreen } from "./menu-screen";

const categories = vi.mocked(fetchCategories);
const products = vi.mocked(fetchProducts);

function page(items = [card()], extra: Partial<ProductPage> = {}): ProductPage {
  return { items, page: 0, size: 12, totalElements: items.length, totalPages: 1, ...extra };
}

function show() {
  return renderMenu(<MenuScreen restaurantRef="r" />);
}

beforeEach(() => {
  search = "";
  replace.mockReset();
  categories.mockReset().mockResolvedValue({
    categories: [
      { id: "c1", name: "Ana yemek", subcategories: [{ id: "s1", name: "Izgaralar" }] },
      { id: "c2", name: "İçecek", subcategories: [] },
    ],
  });
  products.mockReset().mockResolvedValue(page());
});

describe("MenuScreen", () => {
  it("shows a loading state, then the products and the count", async () => {
    show();
    expect(screen.getByRole("status", { name: "Menü yükleniyor" })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { level: 3, name: "Izgara Köfte" })).toBeInTheDocument();
    expect(screen.getByText("1 ürün")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Menü" })).toBeInTheDocument();
  });

  it("links every product to its detail address", async () => {
    show();
    const link = await screen.findByRole("link", { name: /Izgara Köfte/ });
    expect(link).toHaveAttribute("href", "/menu/r/products/p1");
  });

  it("lists categories and shows subcategories of the chosen one", async () => {
    search = "category=c1";
    show();
    expect(await screen.findByRole("button", { name: "Ana yemek" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Izgaralar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "İçecek" })).toHaveAttribute("aria-pressed", "false");
    await waitFor(() => expect(products).toHaveBeenCalledWith("r", expect.objectContaining({ categoryId: "c1" })));
  });

  it("puts the chosen category and subcategory in the URL", async () => {
    search = "category=c1";
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Izgaralar" }));
    expect(replace).toHaveBeenCalledWith("/menu/r?category=c1&sub=s1", { scroll: false });
    fireEvent.click(screen.getByRole("button", { name: "Tümü" }));
    expect(replace).toHaveBeenLastCalledWith("/menu/r", { scroll: false });
  });

  it("sends the search text after a pause", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      show();
      await screen.findByRole("heading", { level: 3 });
      fireEvent.change(screen.getByRole("searchbox", { name: "Menüde ara" }), { target: { value: "  köfte " } });
      expect(replace).not.toHaveBeenCalled();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(350);
      });
      expect(replace).toHaveBeenCalledWith("/menu/r?q=k%C3%B6fte", { scroll: false });
    } finally {
      vi.useRealTimers();
    }
  });

  it("changes the sort order through the URL", async () => {
    show();
    await screen.findByRole("heading", { level: 3 });
    fireEvent.change(screen.getByRole("combobox", { name: "Sırala" }), { target: { value: "basePrice,desc" } });
    expect(replace).toHaveBeenCalledWith("/menu/r?sort=basePrice%2Cdesc", { scroll: false });
  });

  it("ignores an unknown sort value in the URL", async () => {
    search = "sort=evil";
    show();
    await waitFor(() => expect(products).toHaveBeenCalledWith("r", expect.objectContaining({ sort: "name,asc" })));
  });

  it("says the menu is empty when there is nothing and no filter", async () => {
    products.mockResolvedValue(page([]));
    show();
    expect(await screen.findByText("Menü henüz hazır değil")).toBeInTheDocument();
  });

  it("offers to clear the filters when a filter finds nothing", async () => {
    search = "q=yok";
    products.mockResolvedValue(page([]));
    show();
    expect(await screen.findByText("Sonuç bulunamadı")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Filtreleri temizle" }));
    expect(replace).toHaveBeenCalledWith("/menu/r", { scroll: false });
  });

  it("shows the session message for a 404 without a retry", async () => {
    products.mockRejectedValue(new ApiError(404));
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent("Menüye ulaşılamıyor");
    expect(screen.queryByRole("button", { name: "Tekrar dene" })).not.toBeInTheDocument();
  });

  it("retries after a connection failure", async () => {
    products.mockRejectedValueOnce(new ApiError(0)).mockResolvedValueOnce(page());
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent("Bağlantı kurulamadı");
    fireEvent.click(screen.getByRole("button", { name: "Tekrar dene" }));
    expect(await screen.findByRole("heading", { level: 3, name: "Izgara Köfte" })).toBeInTheDocument();
  });

  it("still shows the products when only the categories fail", async () => {
    categories.mockRejectedValue(new ApiError(503));
    show();
    expect(await screen.findByRole("heading", { level: 3, name: "Izgara Köfte" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Kategoriler" })).not.toBeInTheDocument();
  });

  it("appends the next page and hides the button on the last one", async () => {
    products
      .mockResolvedValueOnce(page([card()], { totalElements: 2, totalPages: 2 }))
      .mockResolvedValueOnce(page([card({ id: "p2", name: "Mercimek" })], { page: 1, totalElements: 2, totalPages: 2 }));
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Daha fazla göster" }));
    expect(await screen.findByRole("heading", { level: 3, name: "Mercimek" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Izgara Köfte" })).toBeInTheDocument();
    expect(products).toHaveBeenLastCalledWith("r", expect.objectContaining({ page: 1 }));
    expect(screen.queryByRole("button", { name: "Daha fazla göster" })).not.toBeInTheDocument();
  });

  it("keeps the loaded products and says so when the next page fails", async () => {
    products
      .mockResolvedValueOnce(page([card()], { totalElements: 2, totalPages: 2 }))
      .mockRejectedValueOnce(new ApiError(500));
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Daha fazla göster" }));
    expect(await screen.findByText("Daha fazla ürün yüklenemedi. Lütfen tekrar deneyin.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Izgara Köfte" })).toBeInTheDocument();
  });
});

it("synchronizes search after back and forward navigation and cancels pending edits", async () => {
  search = "q=first";
  const view = show();
  await screen.findByRole("heading", { level: 3 });
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "pending" } });
  search = "q=second";
  // Preserve the provider while rerendering the same screen.
  view.rerender(<MenuScreen restaurantRef="r" />);
  expect(screen.getByRole("searchbox")).toHaveValue("second");
  await waitFor(() => expect(products).toHaveBeenLastCalledWith("r", expect.objectContaining({ q: "second" })));
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 350)); });
  expect(replace).not.toHaveBeenCalled();
  search = "q=first";
  view.rerender(<MenuScreen restaurantRef="r" />);
  expect(screen.getByRole("searchbox")).toHaveValue("first");
});

it("retries categories while retaining the products", async () => {
  categories.mockRejectedValueOnce(new ApiError(503));
  show();
  expect(await screen.findByText("Kategoriler yüklenemedi")).toBeInTheDocument();
  expect(screen.getByRole("heading", { level: 3 })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Kategorileri tekrar yükle" }));
  expect(await screen.findByRole("button", { name: "Ana yemek" })).toBeInTheDocument();
});

it.each(["resolve", "reject"])("ignores a previous A pagination %s after A to B to A", async (outcome) => {
  let resolve!: (value: ProductPage) => void;
  let reject!: (reason: Error) => void;
  products.mockResolvedValue(page([card()], { totalPages: 2 }));
  const view = renderHook(({ q }) => useProductList("r", { q }), { initialProps: { q: "A" } });
  await waitFor(() => expect(view.result.current.loading).toBe(false));
  products.mockReturnValueOnce(new Promise((yes, no) => { resolve = yes; reject = no; }));
  act(() => view.result.current.loadMore());
  view.rerender({ q: "B" });
  await waitFor(() => expect(view.result.current.loading).toBe(false));
  view.rerender({ q: "A" });
  await waitFor(() => expect(view.result.current.loading).toBe(false));
  await act(async () => {
    if (outcome === "resolve") resolve(page([card({ id: "stale" })], { page: 1 }));
    else reject(new Error("old request"));
  });
  expect(view.result.current.items.map(item => item.id)).toEqual(["p1"]);
  expect(view.result.current.loadMoreFailed).toBe(false);
  expect(view.result.current.loadingMore).toBe(false);
});

describe("MenuScreen review fixes", () => {
  it("shows one error panel when categories and products both answer 404", async () => {
    categories.mockRejectedValue(new ApiError(404));
    products.mockRejectedValue(new ApiError(404));
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent("Menüye ulaşılamıyor");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.queryByText("Kategoriler yüklenemedi")).not.toBeInTheDocument();
  });

  it("warns about the categories only when the products did load", async () => {
    categories.mockRejectedValue(new ApiError(503));
    show();
    expect(await screen.findByRole("heading", { level: 3, name: "Izgara Köfte" })).toBeInTheDocument();
    expect(await screen.findByText("Kategoriler yüklenemedi")).toBeInTheDocument();
  });

  it("does not call a closed category a session error, and offers to clear the filters", async () => {
    search = "category=c1";
    products.mockRejectedValueOnce(new ApiError(404)).mockResolvedValue(page());
    show();
    expect(await screen.findByText("Bu kategori artık gösterilmiyor")).toBeInTheDocument();
    expect(screen.queryByText("Menüye ulaşılamıyor")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Filtreleri temizle" }));
    expect(replace).toHaveBeenLastCalledWith("/menu/r", { scroll: false });
  });

  it("treats a 400 for a chosen category the same way", async () => {
    search = "category=c1&sub=s1";
    products.mockRejectedValueOnce(new ApiError(400)).mockResolvedValue(page());
    show();
    expect(await screen.findByText("Bu kategori artık gösterilmiyor")).toBeInTheDocument();
  });

  it("keeps a real session error when a category filter is active but the categories failed too", async () => {
    search = "category=c1";
    categories.mockRejectedValue(new ApiError(404));
    products.mockRejectedValue(new ApiError(404));
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent("Menüye ulaşılamıyor");
  });

  it("keeps a session error for a 404 without any category filter", async () => {
    search = "q=kofte";
    products.mockRejectedValue(new ApiError(404));
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent("Menüye ulaşılamıyor");
  });

  it("reports guest activity only from real interactions", async () => {
    vi.mocked(noteGuestActivity).mockClear();
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Ana yemek" }));
    expect(noteGuestActivity).toHaveBeenCalledTimes(1);
    const link = screen.getByRole("link", { name: /Izgara Köfte/ });
    link.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(link);
    expect(noteGuestActivity).toHaveBeenCalledTimes(2);
  });

  it("does not report activity for an untouched page", async () => {
    vi.mocked(noteGuestActivity).mockClear();
    show();
    await screen.findByRole("heading", { level: 3, name: "Izgara Köfte" });
    expect(noteGuestActivity).not.toHaveBeenCalled();
  });
});

describe("fresh category failure verification", () => {
  it("rejects stale category success when the guest session has expired", async () => {
    const view = show();
    await screen.findByRole("heading", { level: 3 });
    products.mockRejectedValue(new ApiError(404));
    search = "category=c1";
    view.rerender(<MenuScreen restaurantRef="r" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Menüye ulaşılamıyor");
    expect(screen.queryByText("Bu kategori artık gösterilmiyor")).not.toBeInTheDocument();
    expect(products).toHaveBeenLastCalledWith("r", { page: 0, size: 1 });
    expect(products).toHaveBeenCalledTimes(3);
    expect(categories).toHaveBeenCalledTimes(1);
  });

  it("does not claim a category closed when verification is unavailable", async () => {
    search = "category=c1";
    products.mockRejectedValueOnce(new ApiError(404)).mockRejectedValueOnce(new ApiError(503));
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent("Restoran şu an doğrulanamıyor");
    expect(products).toHaveBeenCalledTimes(2);
  });

  it("ignores a delayed verification after filters change", async () => {
    let finish!: (value: ProductPage) => void;
    search = "category=c1";
    products.mockRejectedValueOnce(new ApiError(404)).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    const view = show();
    await waitFor(() => expect(products).toHaveBeenCalledTimes(2));
    search = "";
    view.rerender(<MenuScreen restaurantRef="r" />);
    await screen.findByRole("heading", { level: 3 });
    await act(async () => finish(page()));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(products).toHaveBeenCalledTimes(3);
  });
});
