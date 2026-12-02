"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CustomerOrderLinks } from "@/features/order";
import { noteGuestActivity } from "../api/guest-session";
import { fetchCategories, fetchProducts } from "../api/menu-api";
import { useDebouncedValue } from "../hooks/use-debounced-value";
import { useProductList } from "../hooks/use-product-list";
import { useRemote } from "../hooks/use-remote";
import { useMenuText } from "../i18n/use-menu-text";
import { menuErrorKind, type MenuErrorKind } from "../model/errors";
import { DEFAULT_SORT, SORT_OPTIONS, type SortOption } from "../model/types";
import { CategoryBar } from "./category-bar";
import { ErrorPanel } from "./error-panel";
import { MenuToolbar } from "./menu-toolbar";
import { ProductCard } from "./product-card";
import { ProductGridSkeleton } from "./skeletons";
import { PrimaryAction, StatePanel } from "./state-panel";

const SEARCH_DELAY_MS = 300;
const MAX_ID_LENGTH = 64;

function readId(value: string | null): string | undefined {
  return value && value.length <= MAX_ID_LENGTH ? value : undefined;
}

function readSort(value: string | null): SortOption {
  return SORT_OPTIONS.find((option) => option === value) ?? DEFAULT_SORT;
}

/** The menu home: search, categories, sorting and the product grid. The filters live in the URL so a view can be shared. */
export function MenuScreen({ restaurantRef }: Readonly<{ restaurantRef: string }>) {
  const t = useMenuText();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const categoryId = readId(params.get("category"));
  const subcategoryId = categoryId ? readId(params.get("sub")) : undefined;
  const urlSearch = (params.get("q") ?? "").slice(0, 100);
  const sort = readSort(params.get("sort"));

  const [draft, setDraft] = useState({ source: urlSearch, value: urlSearch });
  if (draft.source !== urlSearch) {
    setDraft({ source: urlSearch, value: urlSearch });
  }
  const search = draft.source === urlSearch ? draft.value : urlSearch;
  const setSearch = (value: string) => setDraft({ source: urlSearch, value });
  const debouncedSearch = useDebouncedValue(draft, SEARCH_DELAY_MS);

  const update = useCallback(
    (changes: Record<string, string | undefined>) => {
      const next = new URLSearchParams(params.toString());
      for (const [name, value] of Object.entries(changes)) {
        if (value) next.set(name, value);
        else next.delete(name);
      }
      const query = next.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );

  useEffect(() => {
    if (debouncedSearch !== draft || draft.source !== urlSearch) return;
    const trimmed = debouncedSearch.value.trim();
    if (trimmed !== urlSearch.trim()) {
      noteGuestActivity();
      update({ q: trimmed || undefined });
    }
  }, [debouncedSearch, draft, urlSearch, update]);

  const loadCategories = useCallback(() => fetchCategories(restaurantRef), [restaurantRef]);
  const categories = useRemote(`categories:${restaurantRef}`, loadCategories);
  const products = useProductList(restaurantRef, {
    categoryId,
    subcategoryId,
    q: urlSearch.trim() || undefined,
    sort,
  });

  const filtered = Boolean(categoryId || urlSearch.trim());

  const productsFailure: MenuErrorKind | null = products.error === undefined ? null : menuErrorKind(products.error);
  const categoryRelated = categoryId !== undefined && (productsFailure === "session" || productsFailure === "invalidLink");
  const failureScope = `${restaurantRef}?${params.toString()}`;
  const [verification, setVerification] = useState<{
    scope: string; error: unknown; kind: MenuErrorKind | "category";
  } | null>(null);

  useEffect(() => {
    if (!categoryRelated) return;
    let active = true;
    // A fresh, unfiltered read proves access to this restaurant now; cached categories cannot prove a live session.
    fetchProducts(restaurantRef, { page: 0, size: 1 }).then(
      () => { if (active) setVerification({ scope: failureScope, error: products.error, kind: "category" }); },
      (error: unknown) => { if (active) setVerification({ scope: failureScope, error: products.error, kind: menuErrorKind(error) }); },
    );
    return () => { active = false; };
  }, [categoryRelated, restaurantRef, failureScope, products.error]);

  const verified = verification?.scope === failureScope && verification.error === products.error ? verification.kind : null;
  const waitingForCategories = categoryRelated && verified === null;
  const categoryUnavailable = categoryRelated && verified === "category";
  const visibleFailure = categoryRelated && verified !== "category" ? verified : productsFailure;
  const showCategoriesNotice = categories.error !== undefined && !products.loading && products.error === undefined;

  function select(category: string | undefined, sub?: string) {
    noteGuestActivity();
    update({ category, sub });
  }

  function clearFilters() {
    setSearch("");
    update({ category: undefined, sub: undefined, q: undefined });
  }

  return (
    <div className="space-y-6">
      <section aria-labelledby="menu-title" className="space-y-1 pt-2">
        <h1 id="menu-title" className="text-3xl font-semibold tracking-tight text-fg sm:text-4xl">
          {t("header.menu")}
        </h1>
        {!products.loading && products.error === undefined && (
          <p className="text-sm text-fg-muted" aria-live="polite">
            {t("list.count", { count: products.totalElements })}
          </p>
        )}
      </section>

      {((products.error === undefined && (!products.loading || categories.data !== undefined)) || categoryUnavailable) && (
        <CustomerOrderLinks restaurantRef={restaurantRef} />
      )}

      <MenuToolbar
        search={search}
        onSearch={setSearch}
        sort={sort}
        onSort={(value) => {
          noteGuestActivity();
          update({ sort: value === DEFAULT_SORT ? undefined : value });
        }}
      />
      {showCategoriesNotice && (
        <StatePanel
          role="alert"
          title={t("states.categoriesFailed")}
          text={t("states.categoriesFailedText")}
          actions={<PrimaryAction onClick={categories.reload}>{t("states.retryCategories")}</PrimaryAction>}
        />
      )}
      {categories.data && categories.data.categories.length > 0 && (
        <CategoryBar
          categories={categories.data.categories}
          categoryId={categoryId}
          subcategoryId={subcategoryId}
          onSelect={select}
        />
      )}

      <section aria-label={t("list.productsLabel")}>
        {(products.loading || waitingForCategories) && <ProductGridSkeleton />}
        {!products.loading && categoryUnavailable && (
          <StatePanel
            role="alert"
            title={t("states.categoryUnavailable.title")}
            text={t("states.categoryUnavailable.text")}
            actions={<PrimaryAction onClick={clearFilters}>{t("states.noResults.clear")}</PrimaryAction>}
          />
        )}
        {!products.loading && !waitingForCategories && !categoryUnavailable && visibleFailure !== null && (
          <ErrorPanel kind={visibleFailure} onRetry={products.reload} />
        )}
        {!products.loading && products.error === undefined && products.items.length === 0 && (
          <StatePanel
            title={filtered ? t("states.noResults.title") : t("states.empty.title")}
            text={filtered ? t("states.noResults.text") : t("states.empty.text")}
            actions={filtered ? <PrimaryAction onClick={clearFilters}>{t("states.noResults.clear")}</PrimaryAction> : undefined}
          />
        )}
        {products.items.length > 0 && (
          <>
            <ul className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {products.items.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  href={`/menu/${encodeURIComponent(restaurantRef)}/products/${encodeURIComponent(product.id)}`}
                  onOpen={() => noteGuestActivity()}
                />
              ))}
            </ul>
            <div className="flex flex-col items-center gap-3 pt-8">
              {products.loadMoreFailed && (
                <p role="alert" className="text-sm text-danger">
                  {t("list.loadMoreFailed")}
                </p>
              )}
              {products.hasMore && (
                <button
                  type="button"
                  disabled={products.loadingMore}
                  onClick={() => {
                    noteGuestActivity();
                    products.loadMore();
                  }}
                  className="inline-flex h-12 items-center rounded-full border border-line bg-surface px-6 font-semibold text-fg hover:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-60"
                >
                  {products.loadingMore ? t("list.loadingMore") : t("list.loadMore")}
                </button>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
