"use client";

import { useId } from "react";
import { useMenuText } from "../i18n/use-menu-text";
import { SORT_OPTIONS, type SortOption } from "../model/types";

const SORT_LABEL = {
  "name,asc": "sort.nameAsc",
  "basePrice,asc": "sort.priceAsc",
  "basePrice,desc": "sort.priceDesc",
} as const satisfies Record<SortOption, `sort.${string}`>;

type MenuToolbarProps = Readonly<{
  search: string;
  onSearch: (value: string) => void;
  sort: SortOption;
  onSort: (value: SortOption) => void;
}>;

export function MenuToolbar({ search, onSearch, sort, onSort }: MenuToolbarProps) {
  const t = useMenuText();
  const searchId = useId();
  const sortId = useId();

  return (
    <div className="flex flex-col gap-3 sm:flex-row">
      <div className="relative flex-1">
        <label htmlFor={searchId} className="sr-only">
          {t("search.label")}
        </label>
        <input
          id={searchId}
          type="search"
          value={search}
          maxLength={100}
          autoComplete="off"
          enterKeyHint="search"
          placeholder={t("search.placeholder")}
          onChange={(e) => onSearch(e.target.value)}
          className="h-12 w-full rounded-2xl border border-line bg-surface px-4 pr-12 text-base text-fg placeholder:text-fg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        />
        {search && (
          <button
            type="button"
            aria-label={t("search.clear")}
            onClick={() => onSearch("")}
            className="absolute right-1 top-1 grid size-10 place-items-center rounded-full text-fg-muted hover:text-fg focus-visible:outline-2 focus-visible:outline-brand"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        )}
      </div>
      <div className="sm:w-56">
        <label htmlFor={sortId} className="sr-only">
          {t("sort.label")}
        </label>
        <select
          id={sortId}
          value={sort}
          onChange={(e) => onSort(e.target.value as SortOption)}
          className="h-12 w-full rounded-2xl border border-line bg-surface px-4 text-base text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          {SORT_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {t(SORT_LABEL[option])}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
