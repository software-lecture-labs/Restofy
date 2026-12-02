"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import * as orderApi from "../api/order-api";
import { useCustomerRoutes } from "./customer-route-scope";
import { onCartCount, unitCount } from "../model/cart-events";

export const NAV_LINK =
  "inline-flex min-h-11 items-center rounded-full border border-transparent px-4 text-base font-medium text-fg hover:border-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand aria-[current=page]:border-brand aria-[current=page]:text-brand-text";

/**
 * The link to the cart with the number of units in it. The number is read once from the Order service and then follows
 * the changes the cart screen and the add-to-cart buttons announce. A failed read just shows no number.
 */
export function CartLink({ href }: Readonly<{ href?: string }> = {}) {
  const t = useTranslations("order.nav");
  const pathname = usePathname();
  const routes = useCustomerRoutes();
  const [count, setCount] = useState(0);

  useEffect(() => {
    let active = true;
    let changed = false;
    const stop = onCartCount((latest) => {
      changed = true;
      setCount(latest);
    });
    orderApi
      .getCart()
      .then((cart) => {
        if (active && !changed) setCount(unitCount(cart));
      })
      .catch(() => undefined);
    return () => {
      active = false;
      stop();
    };
  }, []);

  return (
    <Link
      href={href ?? routes.cart}
      className={NAV_LINK}
      aria-current={pathname === "/table/cart" ? "page" : undefined}
      aria-label={count > 0 ? t("cartWithCount", { count }) : t("cart")}
    >
      {t("cart")}
      {count > 0 ? (
        <span aria-hidden="true" className="ml-2 grid min-w-6 place-items-center rounded-full bg-brand px-1.5 text-sm font-semibold text-brand-fg">
          {count}
        </span>
      ) : null}
    </Link>
  );
}
