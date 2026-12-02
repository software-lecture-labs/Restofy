"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/shared/components/ui/button";
import { MAX_ITEM_QUANTITY } from "../config/limits";
import { useMoney } from "../hooks/use-money";
import type { CartItem } from "../model/types";

type CartLineProps = Readonly<{
  item: CartItem;
  currency: string;
  /** The controls wait: a change is on its way, or the order result is not known yet. */
  disabled: boolean;
  onQuantity: (quantity: number) => void;
  onRemove: () => void;
}>;

const STEP_BUTTON =
  "!h-11 !w-11 !rounded-full !px-0 !shadow-none border border-line !bg-surface-muted !text-fg hover:!border-brand";

export function CartLine({ item, currency, disabled, onQuantity, onRemove }: CartLineProps) {
  const t = useTranslations("order.cart.line");
  const money = useMoney();

  const removed = item.removedIngredients.map((ingredient) => ingredient.name).join(", ");
  const extras = item.extras
    .map((extra) => (extra.quantity > 1 ? t("extraWithCount", { count: extra.quantity, name: extra.name }) : extra.name))
    .join(", ");

  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-lg font-semibold text-fg [overflow-wrap:anywhere]">{item.name}</h2>
          {item.unitGrossMinor === null ? (
            <p className="text-sm text-fg-muted">{t("noPrice")}</p>
          ) : (
            <p className="text-sm text-fg-muted">{t("unitPrice", { price: money(item.unitGrossMinor, currency) })}</p>
          )}
        </div>
        <p className="shrink-0 text-lg font-semibold text-fg">
          {item.lineGrossMinor === null ? "—" : money(item.lineGrossMinor, currency)}
        </p>
      </div>

      {removed ? <p className="text-sm text-fg-muted [overflow-wrap:anywhere]">{t("removed", { list: removed })}</p> : null}
      {extras ? <p className="text-sm text-fg-muted [overflow-wrap:anywhere]">{t("extras", { list: extras })}</p> : null}
      {item.note ? <p className="text-sm text-fg-muted [overflow-wrap:anywhere]">{t("note", { note: item.note })}</p> : null}
      {item.available ? null : (
        <p role="status" className="text-sm font-medium text-danger">
          {t("unavailable")}
        </p>
      )}
      {item.available && item.priceChanged ? (
        <p role="status" className="text-sm font-medium text-brand-text">
          {t("priceChanged")}
        </p>
      ) : null}

      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button
            className={STEP_BUTTON}
            aria-label={t("decrease", { name: item.name })}
            disabled={disabled || item.quantity <= 1}
            onClick={() => onQuantity(item.quantity - 1)}
          >
            −
          </Button>
          <output aria-label={t("quantityLabel", { name: item.name })} className="min-w-8 text-center text-lg font-semibold text-fg">
            {item.quantity}
          </output>
          <Button
            className={STEP_BUTTON}
            aria-label={t("increase", { name: item.name })}
            disabled={disabled || item.quantity >= MAX_ITEM_QUANTITY}
            onClick={() => onQuantity(item.quantity + 1)}
          >
            +
          </Button>
        </div>
        <button
          type="button"
          disabled={disabled}
          onClick={onRemove}
          aria-label={t("remove", { name: item.name })}
          className="inline-flex min-h-11 items-center rounded-full px-4 text-base font-medium text-danger underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-60"
        >
          {t("removeShort")}
        </button>
      </div>
    </li>
  );
}
