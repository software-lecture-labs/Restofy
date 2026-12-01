"use client";

import Link from "next/link";
import { useLocale } from "next-intl";
import { useCallback, type ReactNode } from "react";
import { fetchProduct } from "../api/menu-api";
import { useRemote } from "../hooks/use-remote";
import { useMenuText } from "../i18n/use-menu-text";
import { menuErrorKind } from "../model/errors";
import { availabilityView, formatNumber, formatPriceDelta, formatWeight } from "../model/format";
import type { ProductDetail } from "../model/types";
import { AvailabilityBadge } from "./availability-badge";
import { ErrorPanel } from "./error-panel";
import { PriceLabel } from "./price-label";
import { ProductImage } from "./product-image";
import { ProductDetailSkeleton } from "./skeletons";
import { SecondaryLink, StatePanel } from "./state-panel";

type Props = Readonly<{ restaurantRef: string; productId: string }>;

function Section({ title, children }: Readonly<{ title: string; children: ReactNode }>) {
  return (
    <section className="space-y-2 border-t border-line pt-5">
      <h2 className="text-lg font-semibold text-fg">{title}</h2>
      {children}
    </section>
  );
}

function Fact({ label, value }: Readonly<{ label: string; value: string }>) {
  return (
    <div className="rounded-xl bg-surface-muted px-4 py-3">
      <dt className="text-xs text-fg-muted">{label}</dt>
      <dd className="font-semibold tabular-nums text-fg">{value}</dd>
    </div>
  );
}

function DetailBody({ product }: Readonly<{ product: ProductDetail }>) {
  const t = useMenuText();
  const locale = useLocale();
  const view = availabilityView(product.availability, product.canOrder);
  const orderable = view === "available";
  const facts: [string, string][] = [];
  if (product.calories !== null) facts.push([t("detail.calories"), t("detail.caloriesValue", { value: formatNumber(product.calories, locale) })]);
  if (product.weightGrams !== null) facts.push([t("detail.weight"), t("detail.weightValue", { value: formatWeight(product.weightGrams, locale) })]);
  if (product.estimatedPrepMinutes !== null) facts.push([t("detail.prepTime"), t("detail.prepTimeValue", { value: formatNumber(product.estimatedPrepMinutes, locale) })]);
  const { rating } = product;

  return (
    <article className="grid gap-8 md:grid-cols-2 md:items-start">
      <ProductImage
        url={product.imageUrl}
        name={product.name}
        priority
        dimmed={!orderable}
        className="aspect-[4/3] w-full overflow-hidden rounded-2xl border border-line md:sticky md:top-6"
      />
      <div className="space-y-5">
        <header className="space-y-3">
          <p className="text-sm font-medium text-brand-text">
            {[product.category.name, product.subcategory?.name].filter(Boolean).join(" · ")}
          </p>
          <h1 className="text-3xl font-semibold tracking-tight text-fg sm:text-4xl">{product.name}</h1>
          <div className="flex flex-wrap items-center gap-3">
            <PriceLabel amount={product.basePrice} currency={product.currency} includesVat={product.priceIncludesVat} showVatNote className="text-2xl" />
            <AvailabilityBadge view={view} />
          </div>
          {rating.status === "NOT_RATED" && <p className="text-sm text-fg-muted">{t("detail.notRated")}</p>}
          {rating.status === "RATED" && rating.averageRating !== null && (
            <p className="text-sm text-fg-muted">
              <span className="font-semibold text-fg">{t("detail.ratingValue", { value: formatNumber(rating.averageRating, locale) })}</span>
              {rating.ratingCount !== null && ` · ${t("detail.ratingCount", { count: rating.ratingCount })}`}
            </p>
          )}
        </header>

        {product.description && (
          <Section title={t("detail.description")}>
            <p className="whitespace-pre-line text-fg-muted">{product.description}</p>
          </Section>
        )}
        {product.ingredientsText && (
          <Section title={t("detail.ingredients")}>
            <p className="text-fg-muted">{product.ingredientsText}</p>
          </Section>
        )}
        {product.includedIngredients.length > 0 && (
          <Section title={t("detail.includedIngredients")}>
            <ul className="flex flex-wrap gap-2">
              {product.includedIngredients.map((i) => (
                <li key={i.id} className="rounded-full border border-line px-3 py-1 text-sm text-fg">
                  {i.name}
                  <span className="ml-1.5 text-xs text-fg-muted">{i.removable ? `· ${t("detail.removable")}` : `· ${t("detail.fixed")}`}</span>
                </li>
              ))}
            </ul>
          </Section>
        )}
        {product.extras.length > 0 && (
          <Section title={t("detail.extras")}>
            <ul className="divide-y divide-line rounded-xl border border-line">
              {product.extras.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <span className="text-fg">
                    {e.name}
                    <span className="block text-xs text-fg-muted">{t("detail.extraMax", { max: e.maxQuantity })}</span>
                  </span>
                  <span className="font-semibold tabular-nums text-fg">
                    {e.priceDelta === 0 ? t("detail.extraNoCharge") : formatPriceDelta(e.priceDelta, product.currency, locale)}
                  </span>
                </li>
              ))}
            </ul>
          </Section>
        )}
        {facts.length > 0 && (
          <Section title={t("detail.nutrition")}>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {facts.map(([label, value]) => (
                <Fact key={label} label={label} value={value} />
              ))}
            </dl>
          </Section>
        )}
      </div>
    </article>
  );
}

export function ProductDetailScreen({ restaurantRef, productId }: Props) {
  const t = useMenuText();
  const load = useCallback(() => fetchProduct(restaurantRef, productId), [restaurantRef, productId]);
  const product = useRemote(`product:${restaurantRef}:${productId}`, load);
  const menuHref = `/menu/${encodeURIComponent(restaurantRef)}`;
  const kind = product.error === undefined ? null : menuErrorKind(product.error);

  return (
    <div className="space-y-6 pt-2">
      <Link
        href={menuHref}
        className="inline-flex h-11 items-center gap-2 rounded-full text-sm font-semibold text-brand-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M15 6l-6 6 6 6" />
        </svg>
        {t("detail.back")}
      </Link>
      {product.loading && <ProductDetailSkeleton />}
      {product.data && <DetailBody product={product.data} />}
      {kind === "session" && (
        <StatePanel
          role="alert"
          title={t("states.productNotFound.title")}
          text={t("states.productNotFound.text")}
          actions={<SecondaryLink href={menuHref}>{t("states.backToMenu")}</SecondaryLink>}
        />
      )}
      {kind !== null && kind !== "session" && <ErrorPanel kind={kind} onRetry={product.reload} />}
    </div>
  );
}
