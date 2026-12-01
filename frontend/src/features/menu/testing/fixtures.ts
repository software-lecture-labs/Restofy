import type { ProductCard, ProductDetail } from "../model/types";

export function card(overrides: Partial<ProductCard> = {}): ProductCard {
  return {
    id: "p1",
    name: "Izgara Köfte",
    summary: "Közde pişmiş, yanında pilav",
    imageUrl: "https://cdn.example.test/kofte.jpg",
    basePrice: 250,
    currency: "TRY",
    priceIncludesVat: true,
    category: { id: "c1", name: "Ana yemek" },
    subcategory: null,
    availability: "AVAILABLE",
    canOrder: true,
    ...overrides,
  };
}

export function detail(overrides: Partial<ProductDetail> = {}): ProductDetail {
  return {
    id: "p1",
    name: "Izgara Köfte",
    description: "Dana kıymadan, közde pişirilir.",
    ingredientsText: "Dana kıyma, soğan, tuz",
    imageUrl: "https://cdn.example.test/kofte.jpg",
    category: { id: "c1", name: "Ana yemek" },
    subcategory: { id: "s1", name: "Izgaralar" },
    basePrice: 250,
    currency: "TRY",
    priceIncludesVat: true,
    calories: 640,
    weightGrams: 300,
    estimatedPrepMinutes: 15,
    availability: "AVAILABLE",
    canOrder: true,
    includedIngredients: [{ id: "i1", name: "Soğan", removable: true }],
    extras: [
      { id: "e1", name: "Ekstra pilav", priceDelta: 30, maxQuantity: 2 },
      { id: "e2", name: "Acı sos", priceDelta: 0, maxQuantity: 1 },
    ],
    rating: { status: "RATED", averageRating: 4.5, ratingCount: 12 },
    ...overrides,
  };
}
