import { apiRequest } from "@/shared/lib/api";
import type { CategoriesResponse, ProductDetail, ProductPage, ProductQuery } from "../model/types";

/**
 * The customer menu endpoints of the Menu Service (through the Gateway). The browser sends its own HttpOnly
 * `restofy_guest` cookie with every request; this code never reads, writes or forges it. The restaurant in the address is only a
 * claim: the Menu Service answers only when the QR Service vouched for that same restaurant for this session.
 */
const BASE = "/api/v1/menu/public/restaurants";

function root(restaurantRef: string): string {
  return `${BASE}/${encodeURIComponent(restaurantRef)}`;
}

export function productQueryString({ categoryId, subcategoryId, q, page, size, sort }: ProductQuery): string {
  const params = new URLSearchParams();
  if (categoryId) params.set("categoryId", categoryId);
  if (subcategoryId) params.set("subcategoryId", subcategoryId);
  const text = q?.trim();
  if (text) params.set("q", text);
  if (page !== undefined) params.set("page", String(page));
  if (size !== undefined) params.set("size", String(size));
  if (sort) params.set("sort", sort);
  const query = params.toString();
  return query ? `?${query}` : "";
}

export function fetchCategories(restaurantRef: string): Promise<CategoriesResponse> {
  return apiRequest<CategoriesResponse>(`${root(restaurantRef)}/categories`);
}

export function fetchProducts(restaurantRef: string, query: ProductQuery): Promise<ProductPage> {
  return apiRequest<ProductPage>(`${root(restaurantRef)}/products${productQueryString(query)}`);
}

export function fetchProduct(restaurantRef: string, productId: string): Promise<ProductDetail> {
  return apiRequest<ProductDetail>(`${root(restaurantRef)}/products/${encodeURIComponent(productId)}`);
}
