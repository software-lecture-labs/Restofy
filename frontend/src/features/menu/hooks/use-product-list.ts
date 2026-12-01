"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchProducts, productQueryString } from "../api/menu-api";
import type { ProductCard, ProductQuery } from "../model/types";

const PAGE_SIZE = 12;

type Loaded = Readonly<{
  key: string;
  generation: number;
  items: readonly ProductCard[];
  page: number;
  totalElements: number;
  totalPages: number;
}>;

type Failed = Readonly<{ key: string; error: unknown }>;

export type ProductList = Readonly<{
  items: readonly ProductCard[];
  totalElements: number;
  loading: boolean;
  error: unknown;
  hasMore: boolean;
  loadingMore: boolean;
  loadMoreFailed: boolean;
  loadMore: () => void;
  reload: () => void;
}>;

/** Products of the menu for one filter set; the first page replaces the list, later pages are appended. */
export function useProductList(restaurantRef: string, query: ProductQuery): ProductList {
  const key = `${restaurantRef}?${productQueryString({ ...query, page: 0, size: PAGE_SIZE })}`;
  const { categoryId, subcategoryId, q, sort } = query;
  const generation = useRef(0);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState<Failed | null>(null);
  const [moreState, setMoreState] = useState<Readonly<{ key: string; generation: number; loading: boolean; failed: boolean }> | null>(null);

  const scope = `${key}:${attempt}`;
  const [previousScope, setPreviousScope] = useState(scope);
  if (previousScope !== scope) {
    setPreviousScope(scope);
    setLoaded(null);
    setFailed(null);
    setMoreState(null);
  }

  useEffect(() => {
    const requestGeneration = ++generation.current;
    let active = true;
    fetchProducts(restaurantRef, { categoryId, subcategoryId, q, sort, page: 0, size: PAGE_SIZE }).then(
      (page) => {
        if (!active) return;
        setFailed(null);
        setLoaded({ key, generation: requestGeneration, items: page.items, page: page.page, totalElements: page.totalElements, totalPages: page.totalPages });
      },
      (error: unknown) => active && setFailed({ key, error }),
    );
    return () => {
      active = false;
      generation.current = requestGeneration + 1;
    };
  }, [key, attempt, restaurantRef, categoryId, subcategoryId, q, sort]);

  const current = loaded?.key === key ? loaded : null;
  const currentFailure = failed?.key === key ? failed : null;
  const more = moreState?.key === key && moreState.generation === current?.generation ? moreState : null;

  const loadMore = useCallback(() => {
    if (!current || more?.loading) return;
    const requestGeneration = generation.current;
    setMoreState({ key, generation: requestGeneration, loading: true, failed: false });
    fetchProducts(restaurantRef, { categoryId, subcategoryId, q, sort, page: current.page + 1, size: PAGE_SIZE }).then(
      (page) => {
        if (generation.current !== requestGeneration) return;
        setLoaded((prev) =>
          prev?.key === key
            ? { ...prev, items: [...prev.items, ...page.items], page: page.page, totalPages: page.totalPages }
            : prev,
        );
        setMoreState({ key, generation: requestGeneration, loading: false, failed: false });
      },
      () => {
        if (generation.current === requestGeneration) setMoreState({ key, generation: requestGeneration, loading: false, failed: true });
      },
    );
  }, [current, more?.loading, key, restaurantRef, categoryId, subcategoryId, q, sort]);

  const reload = useCallback(() => {
    setFailed(null);
    setAttempt((n) => n + 1);
  }, []);

  return {
    items: current?.items ?? [],
    totalElements: current?.totalElements ?? 0,
    loading: current === null && currentFailure === null,
    error: currentFailure?.error,
    hasMore: current !== null && current.page + 1 < current.totalPages,
    loadingMore: more?.loading ?? false,
    loadMoreFailed: more?.failed ?? false,
    loadMore,
    reload,
  };
}
