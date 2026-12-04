"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { LineIcon } from "@/shared/components/ui/line-icon";
import { useWaiter } from "./waiter-context";

export const waiterPages = [
  { key: "tables", href: "/admin/waiter", icon: ["M4 4h7v7H4z", "M13 4h7v7h-7z", "M4 13h7v7H4z", "M13 13h7v7h-7z"] },
  { key: "calls", href: "/admin/waiter/calls", icon: ["M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8", "M10 21a2 2 0 0 0 4 0"] },
  { key: "queue", href: "/admin/waiter/queue", icon: ["M3 18h18", "M5 18a7 7 0 0 1 14 0", "M12 7V5"] },
  { key: "orders", href: "/admin/waiter/orders", icon: ["M8 4h8l4 4v12H4V4z", "M8 12h8", "M8 16h5"] },
] as const;

export type WaiterPageKey = (typeof waiterPages)[number]["key"];

/** The four screens of the waiter, with how many calls and ready orders wait right now. */
export function WaiterNav() {
  const t = useTranslations("waiter.pages");
  const pathname = usePathname();
  const { board } = useWaiter();
  const counts: Partial<Record<WaiterPageKey, number | undefined>> = {
    calls: board.openCalls?.length,
    queue: board.awaitingDelivery?.length,
  };

  return (
    <nav aria-label={t("label")} className="min-w-0">
      <ul className="grid grid-cols-2 gap-1 rounded-2xl bg-surface-muted p-1 sm:flex sm:flex-wrap">
        {waiterPages.map(({ key, href, icon }) => {
          const active = pathname === href;
          const count = counts[key];
          return (
            <li key={key}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 font-bold sm:justify-start sm:px-3.5 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text motion-reduce:transition-none ${
                  active ? "bg-surface text-fg shadow-[0_1px_3px_rgb(28_20_14/0.18)]" : "text-fg-muted hover:text-fg"
                }`}
              >
                <LineIcon paths={icon} strokeWidth={2} className={`hidden size-5 shrink-0 sm:block ${active ? "text-brand-text" : ""}`} />
                {t(key)}
                {count !== undefined && count > 0 && (
                  <span
                    className={`grid min-w-6 place-items-center rounded-full px-1.5 text-xs leading-6 font-bold ${
                      key === "calls" ? "bg-brand text-brand-fg" : "w-tone-ready"
                    }`}
                  >
                    <span className="sr-only">{t("waiting", { count })}</span>
                    <span aria-hidden="true">{count}</span>
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
