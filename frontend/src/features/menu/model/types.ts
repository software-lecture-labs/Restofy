/**
 * The customer menu as the Menu Service returns it (`PublicCategoriesResponse`, `PublicProductCardResponse`,
 * `PublicProductDetailResponse`, `PageResponse`). Prices are JSON numbers; fields the restaurant did not provide are
 * `null`, and a null is shown as "nothing", never as zero.
 */

export type AvailabilityStatus = "AVAILABLE" | "OUT_OF_STOCK" | "TEMPORARILY_CLOSED";

export type CategoryRef = Readonly<{ id: string; name: string }>;

export type Category = Readonly<{ id: string; name: string; subcategories: readonly CategoryRef[] }>;

export type CategoriesResponse = Readonly<{ categories: readonly Category[] }>;

export type ProductCard = Readonly<{
  id: string;
  name: string;
  summary: string | null;
  imageUrl: string | null;
  basePrice: number;
  currency: string;
  priceIncludesVat: boolean;
  category: CategoryRef;
  subcategory: CategoryRef | null;
  availability: AvailabilityStatus;
  canOrder: boolean;
}>;

export type ProductPage = Readonly<{
  items: readonly ProductCard[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}>;

export type IncludedIngredient = Readonly<{ id: string; name: string; removable: boolean }>;

export type Extra = Readonly<{ id: string; name: string; priceDelta: number; maxQuantity: number }>;

export type RatingStatus = "RATED" | "NOT_RATED" | "UNAVAILABLE";

export type Rating = Readonly<{
  status: RatingStatus;
  averageRating: number | null;
  ratingCount: number | null;
}>;

export type ProductDetail = Readonly<{
  id: string;
  name: string;
  description: string | null;
  ingredientsText: string | null;
  imageUrl: string | null;
  category: CategoryRef;
  subcategory: CategoryRef | null;
  basePrice: number;
  currency: string;
  priceIncludesVat: boolean;
  calories: number | null;
  weightGrams: number | null;
  estimatedPrepMinutes: number | null;
  availability: AvailabilityStatus;
  canOrder: boolean;
  includedIngredients: readonly IncludedIngredient[];
  extras: readonly Extra[];
  rating: Rating;
}>;

/** The sort values the Menu Service accepts (`sort=field,direction`). */
export const SORT_OPTIONS = ["name,asc", "basePrice,asc", "basePrice,desc"] as const;
export type SortOption = (typeof SORT_OPTIONS)[number];
export const DEFAULT_SORT: SortOption = "name,asc";

export type ProductQuery = Readonly<{
  categoryId?: string;
  subcategoryId?: string;
  q?: string;
  page?: number;
  size?: number;
  sort?: SortOption;
}>;
