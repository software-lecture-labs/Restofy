"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { LineIcon } from "@/shared/components/ui/line-icon";
import { adminSections, isSectionPath } from "../config/admin-sections";

/** The sections of the panel: a tab bar at the bottom of small screens, a column in the sidebar on large ones. */
export function AdminNav() {
  const t = useTranslations("admin");
  const pathname = usePathname();

  return (
    <nav
      aria-label={t("layout.navigation")}
      className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] lg:static lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:border-t-0 lg:bg-transparent lg:px-4 lg:py-1"
    >
      <ul className="flex gap-1 lg:flex-col lg:gap-2">
        {adminSections.map(({ key, href, icon }) => {
          const active = isSectionPath(pathname, href);
          return (
            <li key={key} className="min-w-0 flex-1">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex h-full flex-col items-center gap-1 rounded-2xl p-1.5 text-center text-xs leading-tight transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-text motion-reduce:transition-none lg:flex-row lg:gap-3.5 lg:p-2 lg:text-start lg:text-base ${
                  active
                    ? "bg-brand font-semibold text-brand-fg lg:shadow-brand"
                    : "font-medium text-fg-muted hover:bg-surface-muted hover:text-fg"
                }`}
              >
                <span
                  className={`grid shrink-0 place-items-center lg:size-10 lg:rounded-xl ${
                    active ? "lg:bg-brand-fg lg:text-brand" : "lg:bg-surface-muted lg:text-brand-text"
                  }`}
                >
                  <LineIcon paths={icon} className="size-5 lg:size-6" />
                </span>
                {t(`sections.${key}.title`)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
