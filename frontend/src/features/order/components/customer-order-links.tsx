"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { customerRoutes } from "../config/routes";
import { CartLink, NAV_LINK } from "./cart-link";

export function CustomerOrderLinks({ restaurantRef }: Readonly<{ restaurantRef: string }>) {
  const t = useTranslations("order.nav");
  const routes = customerRoutes(restaurantRef);

  return (
    <nav aria-label={t("label")} className="flex flex-wrap items-center gap-1">
      <CartLink href={routes.cart} />
      <Link href={routes.orders} className={NAV_LINK}>{t("orders")}</Link>
    </nav>
  );
}
