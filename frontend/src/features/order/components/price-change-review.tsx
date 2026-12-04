"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/shared/components/ui/button";
import { useMoney } from "../hooks/use-money";
import type { PriceChange, PriceChangedDetails } from "../model/types";

type PriceChangeReviewProps = Readonly<{
  details: PriceChangedDetails;
  pending: boolean;
  onAccept: () => void;
  onDecline: () => void;
}>;

/**
 * The server priced the cart differently from what the customer reviewed, so nothing was ordered. This screen names
 * what changed and the new total; the order is only placed after an explicit acceptance of exactly these prices.
 */
export function PriceChangeReview({ details, pending, onAccept, onDecline }: PriceChangeReviewProps) {
  const t = useTranslations("order.cart.review");
  const money = useMoney();
  const currency = details.cart.currency ?? "TRY";

  const nameOf = (change: PriceChange) =>
    change.name ?? details.cart.items.find((item) => item.cartItemId === change.cartItemId)?.name ?? "";
  const amount = (minor: number | null) => (minor === null ? t("unknownPrice") : money(minor, currency));

  function describe(change: PriceChange): string {
    const name = nameOf(change);
    switch (change.component) {
      case "PRODUCT_PRICE":
        return t("product", { name, previous: amount(change.previous), current: amount(change.current) });
      case "EXTRA_PRICE":
        return t("extra", { name, previous: amount(change.previous), current: amount(change.current) });
      case "TAX_RATE":
        return t("tax", { name });
      default:
        return t("other", { name });
    }
  }

  return (
    <section aria-labelledby="price-review-heading" className="flex flex-col gap-4 rounded-2xl border border-brand bg-surface p-5">
      <h2 id="price-review-heading" className="text-xl font-semibold text-fg">
        {t("heading")}
      </h2>
      <p role="alert" className="text-fg-muted">
        {t("hint")}
      </p>
      <ul aria-label={t("changesLabel")} className="flex flex-col gap-2 text-fg">
        {details.priceChanges.map((change, index) => (
          <li key={`${change.cartItemId}-${change.component}-${change.name ?? index}`} className="[overflow-wrap:anywhere]">
            {describe(change)}
          </li>
        ))}
      </ul>
      <p className="flex items-baseline justify-between text-lg font-semibold text-fg">
        <span>{t("newTotal")}</span>
        <span>{money(details.currentTotalMinor, currency)}</span>
      </p>
      <div className="flex flex-col gap-3">
        <Button onClick={onAccept} disabled={pending}>
          {t("accept")}
        </Button>
        <Button
          onClick={onDecline}
          disabled={pending}
          className="!bg-surface-muted !text-fg !shadow-none border border-line hover:!border-brand"
        >
          {t("decline")}
        </Button>
      </div>
    </section>
  );
}
