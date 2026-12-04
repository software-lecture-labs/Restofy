"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { LineIcon } from "@/shared/components/ui/line-icon";
import { adminSections, isSectionPath } from "../config/admin-sections";

/** Where the person is in the panel, at the top of the page. */
export function AdminBreadcrumb() {
  const t = useTranslations("admin");
  const pathname = usePathname();
  const section = adminSections.find(({ href }) => isSectionPath(pathname, href));

  return (
    <nav
      aria-label={t("layout.breadcrumb")}
      className="border-b border-line px-5 py-4 text-lg lg:px-8 lg:py-6 lg:text-2xl"
    >
      <ol className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <li>
          <Link
            href="/admin"
            className="rounded-md py-2 text-fg-muted hover:text-brand-text focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-text"
          >
            {t("layout.panel")}
          </Link>
        </li>
        {section ? (
          <li className="flex items-center gap-3">
            <span aria-hidden="true" className="text-fg-muted">
              /
            </span>
            <LineIcon paths={section.icon} className="size-6 shrink-0 text-brand-text lg:size-7" />
            <span aria-current="page" className="font-semibold tracking-tight">
              {t(`sections.${section.key}.title`)}
            </span>
          </li>
        ) : null}
      </ol>
    </nav>
  );
}
