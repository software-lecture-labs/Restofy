import type { MessageShape } from "./shape";
import type { tr } from "./tr";

/** Customer menu texts, English. Same keys as the Turkish file (a test enforces it). */
export const en: MessageShape<typeof tr> = {
  entry: {
    title: "Open menu",
    loading: "Opening your table session…",
    failed: "Could not open the menu",
    invalid: "The QR link is invalid or no longer usable. Scan the current QR code on your table again.",
    limited: "Too many attempts. Wait a while and scan the QR code again.",
    unavailable: "The service is unavailable. Scan the QR code again later.",
    unknown: "We could not confirm whether the session opened. The request was not retried automatically. Check your connection and scan your table QR code again if needed.",
  },
  skipLink: "Skip to content",
  header: {
    menu: "Menu",
    languageLabel: "Language",
    languageTr: "Türkçe",
    languageEn: "English",
  },
  search: {
    label: "Search the menu",
    placeholder: "Search food or drinks",
    clear: "Clear search",
  },
  categories: {
    label: "Categories",
    all: "All",
    subLabel: "Subcategories",
    allInCategory: "All {name}",
  },
  sort: {
    label: "Sort by",
    nameAsc: "Name (A-Z)",
    priceAsc: "Price: low to high",
    priceDesc: "Price: high to low",
  },
  list: {
    count: "{count, plural, one {# item} other {# items}}",
    loadMore: "Show more",
    loadingMore: "Loading…",
    loadMoreFailed: "More items could not be loaded. Please try again.",
    productsLabel: "Products",
  },
  price: {
    vatIncluded: "VAT included",
    vatExcluded: "VAT excluded",
  },
  availability: {
    available: "Available",
    outOfStock: "Sold out",
    temporarilyClosed: "Temporarily closed",
    unavailable: "Cannot be ordered right now",
  },
  detail: {
    back: "Back to menu",
    description: "Description",
    ingredients: "Ingredients",
    includedIngredients: "Comes with",
    removable: "Can be removed",
    fixed: "Cannot be removed",
    extras: "Extras",
    extraMax: "Up to {max}",
    extraNoCharge: "No extra charge",
    nutrition: "Product facts",
    calories: "Calories",
    caloriesValue: "{value} kcal",
    weight: "Weight",
    weightValue: "{value} g",
    prepTime: "Estimated preparation",
    prepTimeValue: "{value} min",
    rating: "Rating",
    ratingValue: "Average {value}",
    ratingCount: "{count, plural, one {# rating} other {# ratings}}",
    notRated: "No ratings yet",
  },
  states: {
    categoriesFailed: "Categories could not be loaded",
    categoriesFailedText: "You can keep browsing products. Try loading the categories again.",
    retryCategories: "Retry categories",
    loading: "Loading the menu",
    retry: "Try again",
    backToMenu: "Back to menu",
    empty: {
      title: "The menu is not ready yet",
      text: "This restaurant is not showing any items right now. Please look again in a moment or ask our staff.",
    },
    categoryUnavailable: {
      title: "This category is no longer shown",
      text: "The category you chose may have been closed or changed. Clear the filters to see the whole menu.",
    },
    noResults: {
      title: "No results",
      text: "Nothing matches your search or the selected category. Clear the filters and try again.",
      clear: "Clear filters",
    },
    errors: {
      session: {
        title: "The menu cannot be opened",
        text: "Your QR session was not found or may have expired. Scan the QR code on your table again to open the menu.",
      },
      unverified: {
        title: "The restaurant cannot be verified right now",
        text: "The security check could not be completed for the moment, so the menu is not shown. Please try again shortly.",
      },
      tooManyRequests: {
        title: "Too many requests",
        text: "Please wait a few seconds and try again.",
      },
      invalidLink: {
        title: "This link is not valid",
        text: "The menu link looks wrong. Scan the QR code on your table again.",
      },
      offline: {
        title: "Could not connect",
        text: "Check your internet connection and try again.",
      },
      unknown: {
        title: "The menu cannot be opened right now",
        text: "Something unexpected happened. Please try again.",
      },
    },
    productNotFound: {
      title: "Product not found",
      text: "This product is not on the menu, is no longer shown, or your QR session may have ended. Go back to the menu to pick another item or scan the QR code again.",
    },
  },
};
