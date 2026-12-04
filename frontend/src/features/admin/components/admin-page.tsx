import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { LineIcon } from "@/shared/components/ui/line-icon";
import { adminSections, type AdminSectionKey } from "../config/admin-sections";
import { QrMotif } from "./qr-motif";

type AdminPageProps = Readonly<{
  section: AdminSectionKey;
  children?: ReactNode;
}>;

/**
 * One section of the panel. Its heading is only for screen readers, since the breadcrumb already shows the section.
 * Without content it says that the page is still missing.
 */
export function AdminPage({ section, children }: AdminPageProps) {
  const t = useTranslations("admin");
  const icon = adminSections.filter(({ key }) => key === section).flatMap((entry) => entry.icon);

  return (
    <div className="flex flex-1 flex-col">
      <h1 className="sr-only">{t(`sections.${section}.title`)}</h1>

      {children ?? (
        <div className="relative -m-5 flex min-h-80 flex-1 flex-col items-center justify-center gap-7 overflow-hidden rounded-b-3xl px-6 py-12 text-center lg:-m-8">
          <QrMotif className="absolute -end-8 -bottom-6 hidden w-56 text-surface-muted sm:block xl:w-72" />
          <div className="relative grid size-28 place-items-center rounded-[2rem] border-[10px] border-surface-muted bg-surface">
            <div className="grid size-16 place-items-center rounded-2xl bg-brand text-brand-fg shadow-brand">
              <LineIcon paths={icon} className="size-8" />
            </div>
          </div>
          <p className="relative max-w-prose text-lg text-fg-muted">{t("layout.empty")}</p>
        </div>
      )}
    </div>
  );
}
