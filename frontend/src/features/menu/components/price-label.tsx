"use client";

import { useLocale } from "next-intl";
import { useMenuText } from "../i18n/use-menu-text";
import { formatPrice } from "../model/format";

type PriceLabelProps = Readonly<{
  amount: number;
  currency: string;
  includesVat: boolean;
  showVatNote?: boolean;
  className?: string;
}>;

export function PriceLabel({ amount, currency, includesVat, showVatNote = false, className = "" }: PriceLabelProps) {
  const t = useMenuText();
  const locale = useLocale();
  return (
    <p className={`font-semibold tabular-nums text-fg ${className}`}>
      {formatPrice(amount, currency, locale)}
      {showVatNote && (
        <span className="ml-2 text-xs font-normal text-fg-muted">
          {includesVat ? t("price.vatIncluded") : t("price.vatExcluded")}
        </span>
      )}
    </p>
  );
}
