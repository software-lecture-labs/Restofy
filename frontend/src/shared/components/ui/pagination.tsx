"use client";

import { useTranslations } from "next-intl";

type PaginationProps = Readonly<{
  /** Counted from zero. */
  page: number;
  pages: number;
  /** Which part of the list is shown. */
  summary: string;
  onChange: (page: number) => void;
}>;

const look =
  "min-h-11 min-w-11 rounded-[13px] border border-transparent px-3 font-medium hover:border-brand focus-visible:outline-2 focus-visible:outline-brand-text aria-disabled:cursor-not-allowed aria-disabled:border-transparent aria-disabled:opacity-40 aria-[current]:bg-surface-muted aria-[current]:font-bold";

/** Goes through the pages of a list. */
export function Pagination({ page, pages, summary, onChange }: PaginationProps) {
  const t = useTranslations("pagination");
  // Not `disabled`: a button that disables itself on the last page would lose the keyboard focus.
  const step = (label: string, target: number) => {
    const missing = target < 0 || target >= pages;
    return (
      <button type="button" aria-disabled={missing} onClick={() => !missing && onChange(target)} className={look}>
        {label}
      </button>
    );
  };

  return (
    <nav
      aria-label={t("label")}
      className="flex flex-wrap items-center justify-between gap-2 text-sm max-[700px]:justify-center"
    >
      <span className="text-fg-muted">{summary}</span>
      <div className="flex flex-wrap gap-1 max-[700px]:justify-center">
        {step(t("previous"), page - 1)}
        {Array.from({ length: pages }, (_, index) => (
          <button
            key={index}
            type="button"
            aria-label={t("page", { page: index + 1 })}
            aria-current={index === page ? "page" : undefined}
            onClick={() => onChange(index)}
            className={look}
          >
            {index + 1}
          </button>
        ))}
        {step(t("next"), page + 1)}
      </div>
    </nav>
  );
}
