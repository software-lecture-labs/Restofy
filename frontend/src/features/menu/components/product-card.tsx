"use client";

import Link from "next/link";
import { useMenuText } from "../i18n/use-menu-text";
import { availabilityView } from "../model/format";
import type { ProductCard as ProductCardModel } from "../model/types";
import { AvailabilityBadge } from "./availability-badge";
import { PriceLabel } from "./price-label";
import { ProductImage } from "./product-image";

type ProductCardProps = Readonly<{ product: ProductCardModel; href: string }>;

export function ProductCard({ product, href }: ProductCardProps) {
  const t = useMenuText();
  const view = availabilityView(product.availability, product.canOrder);
  const orderable = view === "available";

  return (
    <li className="group">
      <Link
        href={href}
        aria-label={t("card.details", { name: product.name })}
        className="flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-surface transition-[border-color,transform] duration-200 hover:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand motion-safe:hover:-translate-y-0.5"
      >
        <ProductImage url={product.imageUrl} name="" className="aspect-[4/3] w-full" dimmed={!orderable} />
        <div className="flex flex-1 flex-col gap-2 p-4">
          <h3 className="text-base font-semibold leading-snug text-fg">{product.name}</h3>
          {product.summary && <p className="line-clamp-2 text-sm text-fg-muted">{product.summary}</p>}
          <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2">
            <PriceLabel
              amount={product.basePrice}
              currency={product.currency}
              includesVat={product.priceIncludesVat}
              className={`text-lg ${orderable ? "" : "text-fg-muted"}`}
            />
            {!orderable && <AvailabilityBadge view={view} />}
          </div>
        </div>
      </Link>
    </li>
  );
}
