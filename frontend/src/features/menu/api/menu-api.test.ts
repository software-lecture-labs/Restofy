import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchCategories, fetchProduct, fetchProducts, productQueryString } from "./menu-api";

function mockFetch(body: unknown = {}, status = 200) {
  const fn = vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })));
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe("productQueryString", () => {
  it("is empty without filters", () => {
    expect(productQueryString({})).toBe("");
  });

  it("encodes every filter and trims the search text", () => {
    const query = productQueryString({ categoryId: "c 1", subcategoryId: "s1", q: "  çay & kahve ", page: 2, size: 12, sort: "basePrice,desc" });
    const params = new URLSearchParams(query);
    expect(params.get("categoryId")).toBe("c 1");
    expect(params.get("q")).toBe("çay & kahve");
    expect(params.get("page")).toBe("2");
    expect(params.get("size")).toBe("12");
    expect(params.get("sort")).toBe("basePrice,desc");
  });

  it("leaves out a blank search", () => {
    expect(productQueryString({ q: "   " })).toBe("");
  });
});

describe("menu endpoints", () => {
  it("call the public menu paths with the restaurant and product encoded", async () => {
    const fn = mockFetch();
    await fetchCategories("rest/1");
    await fetchProducts("rest/1", { q: "a" });
    await fetchProduct("rest/1", "p 1");
    const urls = fn.mock.calls.map((c) => String(c[0]));
    expect(urls[0]).toContain("/api/v1/menu/public/restaurants/rest%2F1/categories");
    expect(urls[1]).toContain("/api/v1/menu/public/restaurants/rest%2F1/products?q=a");
    expect(urls[2]).toContain("/api/v1/menu/public/restaurants/rest%2F1/products/p%201");
  });

  it("sends the browser's own cookies and nothing else for identity", async () => {
    const fn = mockFetch();
    await fetchCategories("r");
    const init = fn.mock.calls[0][1] as RequestInit;
    expect(init.credentials).toBe("include");
    expect(JSON.stringify(init.headers ?? {})).not.toMatch(/authorization|restaurant|role/i);
  });

  it("rejects with the status of a failed answer", async () => {
    mockFetch({}, 404);
    await expect(fetchProduct("r", "p")).rejects.toMatchObject({ status: 404 });
  });
});
