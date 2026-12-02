"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useState, type ReactNode } from "react";
import { AddToCartButton, MAX_ITEM_QUANTITY, MAX_TEXT_LENGTH } from "@/features/order";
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
const FIELD = "min-h-11 rounded-lg border border-line bg-surface px-3 text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

function validQuantity(value: number, min: number, max: number) {
  return Number.isInteger(value) && value >= min && value <= max;
}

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
  const orderText = useTranslations("order.add");
  const locale = useLocale();
  const view = availabilityView(product.availability, product.canOrder);
  const orderable = view === "available";
  const [quantity, setQuantity] = useState(1);
  const [removed, setRemoved] = useState<string[]>([]);
  const [extraQuantities, setExtraQuantities] = useState<Record<string, number>>({});
  const [note, setNote] = useState("");
  const extras = product.extras
    .map(({ id, maxQuantity }) => ({ ingredientId: id, quantity: extraQuantities[id] ?? 0, maxQuantity }));
  const selectionValid = validQuantity(quantity, 1, MAX_ITEM_QUANTITY)
    && extras.every((extra) => validQuantity(extra.quantity, 0, extra.maxQuantity));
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
                <li key={i.id}>
                  {orderable && i.removable ? (
                    <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-line px-3 py-1 text-sm text-fg has-checked:border-brand focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand">
                      <input
                        type="checkbox"
                        className="size-4 accent-brand"
                        checked={removed.includes(i.id)}
                        onChange={(event) => {
                          const checked = event.currentTarget.checked;
                          setRemoved((current) => checked ? [...current, i.id] : current.filter((id) => id !== i.id));
                        }}
                      />
                      {orderText("removeIngredient", { name: i.name })}
                    </label>
                  ) : (
                    <span className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line px-3 py-1 text-sm text-fg">
                      {i.name}
                      <span className="text-xs text-fg-muted">{i.removable ? t("detail.removable") : t("detail.fixed")}</span>
                    </span>
                  )}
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
                  <div className="flex flex-wrap items-center justify-end gap-3">
                    <span className="font-semibold tabular-nums text-fg">
                      {e.priceDelta === 0 ? t("detail.extraNoCharge") : formatPriceDelta(e.priceDelta, product.currency, locale)}
                    </span>
                    {orderable && (
                      <input
                        type="number"
                        aria-label={orderText("extraQuantity", { name: e.name })}
                        className={`${FIELD} w-20`}
                        min={0}
                        max={e.maxQuantity}
                        value={Number.isNaN(extraQuantities[e.id]) ? "" : (extraQuantities[e.id] ?? 0)}
                        onChange={(event) => {
                          const amount = event.currentTarget.valueAsNumber;
                          setExtraQuantities((current) => ({ ...current, [e.id]: amount }));
                        }}
                      />
                    )}
                  </div>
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
        {orderable && (
          <div className="space-y-4 border-t border-line pt-5">
            <label className="flex flex-wrap items-center justify-between gap-3 text-sm font-medium">
              {orderText("quantity")}
              <input
                type="number"
                className={`${FIELD} w-20`}
                min={1}
                max={MAX_ITEM_QUANTITY}
                value={Number.isNaN(quantity) ? "" : quantity}
                onChange={(event) => setQuantity(event.currentTarget.valueAsNumber)}
              />
            </label>
            <label className="grid gap-2 text-sm font-medium">
              {orderText("note")}
              <textarea
                className={`${FIELD} py-2`}
                maxLength={MAX_TEXT_LENGTH}
                rows={2}
                value={note}
                onChange={(event) => setNote(event.currentTarget.value)}
              />
            </label>
            <AddToCartButton
              productId={product.id}
              productName={product.name}
              quantity={quantity}
              customization={{
                removedIngredientIds: removed,
                extras: extras.filter((extra) => extra.quantity > 0).map(({ ingredientId, quantity }) => ({ ingredientId, quantity })),
                note: note.trim() || undefined,
              }}
              disabled={!selectionValid}
            />
          </div>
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
      {product.data && <DetailBody key={`${restaurantRef}:${productId}`} product={product.data} />}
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
