"use client";

import { useMenuText } from "../i18n/use-menu-text";
import type { Category } from "../model/types";

type CategoryBarProps = Readonly<{
  categories: readonly Category[];
  categoryId: string | undefined;
  subcategoryId: string | undefined;
  onSelect: (categoryId: string | undefined, subcategoryId?: string) => void;
}>;

const CHIP =
  "h-11 shrink-0 whitespace-nowrap rounded-full border px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";
const ON = "border-brand bg-brand text-brand-fg";
const OFF = "border-line bg-surface text-fg hover:border-brand";

export function CategoryBar({ categories, categoryId, subcategoryId, onSelect }: CategoryBarProps) {
  const t = useMenuText();
  const selected = categories.find((c) => c.id === categoryId);

  return (
    <div className="space-y-2">
      <nav aria-label={t("categories.label")}>
        <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
          <li>
            <button type="button" aria-pressed={!categoryId} className={`${CHIP} ${categoryId ? OFF : ON}`} onClick={() => onSelect(undefined)}>
              {t("categories.all")}
            </button>
          </li>
          {categories.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                aria-pressed={c.id === categoryId}
                className={`${CHIP} ${c.id === categoryId ? ON : OFF}`}
                onClick={() => onSelect(c.id)}
              >
                {c.name}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      {selected && selected.subcategories.length > 0 && (
        <nav aria-label={t("categories.subLabel")}>
          <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
            <li>
              <button
                type="button"
                aria-pressed={!subcategoryId}
                className={`${CHIP} ${subcategoryId ? OFF : ON}`}
                onClick={() => onSelect(selected.id)}
              >
                {t("categories.allInCategory", { name: selected.name })}
              </button>
            </li>
            {selected.subcategories.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  aria-pressed={s.id === subcategoryId}
                  className={`${CHIP} ${s.id === subcategoryId ? ON : OFF}`}
                  onClick={() => onSelect(selected.id, s.id)}
                >
                  {s.name}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}
