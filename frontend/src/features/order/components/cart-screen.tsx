"use client";

import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/shared/components/ui/button";
import { useCustomerRoutes } from "./customer-route-scope";
import { MAX_TEXT_LENGTH } from "../config/limits";
import { useCart } from "../hooks/use-cart";
import { useCheckout, type CheckoutController } from "../hooks/use-checkout";
import { useMoney } from "../hooks/use-money";
import type { Cart } from "../model/types";
import { CartLine } from "./cart-line";
import { CustomerShell } from "./customer-shell";
import { FulfillmentBadge } from "./status-badge";
import { PriceChangeReview } from "./price-change-review";
import { ProblemNotice } from "./problem-notice";
import { SessionEnded } from "./session-ended";

const LINK_BUTTON =
  "inline-flex h-12 w-full items-center justify-center rounded-2xl bg-brand px-6 text-base font-semibold text-brand-fg hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand";
const QUIET_BUTTON = "!bg-surface-muted !text-fg !shadow-none border border-line hover:!border-brand";
const QUIET_LINK = "!bg-surface-muted !text-fg border border-line";

/** Why the order button is off, in the customer's words; null when the cart can be ordered. */
function blockedReason(cart: Cart): "blockedSession" | "blockedUnavailable" | "blockedPrice" | null {
  if (!cart.sessionActive) return "blockedSession";
  if (cart.items.some((item) => !item.available)) return "blockedUnavailable";
  if (cart.items.some((item) => item.lineGrossMinor === null)) return "blockedPrice";
  return null;
}

type CartSummaryProps = Readonly<{
  cart: Cart;
  checkout: CheckoutController;
  locked: boolean;
  note: string;
  onNoteChange: (note: string) => void;
}>;

function CartSummary({ cart, checkout, locked, note, onNoteChange }: CartSummaryProps) {
  const t = useTranslations("order.cart");
  const routes = useCustomerRoutes();
  const money = useMoney();
  const currency = cart.currency ?? "TRY";
  const blocked = blockedReason(cart);
  const checkoutState = checkout.state;
  const submitting = checkoutState.kind === "submitting";
  const outcomeUnknown = checkoutState.kind === "failed" && checkoutState.outcomeUnknown;

  return (
    <section aria-labelledby="summary-heading" className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5">
      <h2 id="summary-heading" className="text-lg font-semibold text-fg">
        {t("summary.heading")}
      </h2>
      <p className="flex items-baseline justify-between text-xl font-semibold text-fg">
        <span>{t("summary.total")}</span>
        <span>{money(cart.totals.grossMinor, currency)}</span>
      </p>
      {cart.totals.vatMinor === null ? null : (
        <p className="flex items-baseline justify-between text-sm text-fg-muted">
          <span>{t("summary.vat")}</span>
          <span>{money(cart.totals.vatMinor, currency)}</span>
        </p>
      )}
      {cart.estimate ? <p className="text-sm text-fg-muted">{t("summary.estimate")}</p> : null}

      <div className="flex flex-col gap-1.5">
        <label htmlFor="order-note" className="text-sm font-semibold text-fg">
          {t("note.label")}
        </label>
        <textarea
          id="order-note"
          value={note}
          maxLength={MAX_TEXT_LENGTH}
          rows={2}
          disabled={locked}
          aria-describedby="order-note-hint"
          onChange={(event) => onNoteChange(event.target.value)}
          className="w-full rounded-2xl border border-line bg-surface-muted px-4 py-3 text-base text-fg focus:border-brand focus:outline-none disabled:opacity-60"
        />
        <p id="order-note-hint" className="text-sm text-fg-muted">
          {outcomeUnknown ? t("note.lockedHint") : t("note.hint", { max: MAX_TEXT_LENGTH })}
        </p>
      </div>

      {checkoutState.kind === "failed" && !checkoutState.outcomeUnknown ? (
        <ProblemNotice problem={checkoutState.problem} retryAfterSeconds={checkoutState.retryAfterSeconds} />
      ) : null}

      {outcomeUnknown ? (
        <div role="alert" className="flex flex-col gap-3 rounded-2xl border border-danger p-4">
          <h3 className="font-semibold text-fg">{t("unknownOutcome.heading")}</h3>
          <p className="text-sm text-fg-muted">{t("unknownOutcome.hint")}</p>
          <Button onClick={() => void checkout.retry(cart, note)}>{t("unknownOutcome.retry")}</Button>
          <Link href={routes.orders} className={`${LINK_BUTTON} ${QUIET_LINK}`}>
            {t("unknownOutcome.checkOrders")}
          </Link>
        </div>
      ) : (
        <>
          {blocked ? <p className="text-sm text-danger">{t(`checkout.${blocked}`)}</p> : null}
          <Button disabled={blocked !== null || locked} onClick={() => void checkout.placeOrder(cart, note)}>
            {submitting ? t("checkout.submitting") : t("checkout.submit")}
          </Button>
        </>
      )}
    </section>
  );
}

/**
 * The guest's cart and the order button. The screen shows what the server answered and only forwards the customer's
 * choices (quantity, removal, note, "order this cart"); prices, totals and the VAT are the server's. Ordering names
 * the cart version, total and price fingerprint the customer is looking at, and a changed price has to be accepted
 * on its own screen before the order goes through.
 */
export function CartScreen() {
  const routes = useCustomerRoutes();
  const t = useTranslations("order.cart");
  const money = useMoney();
  const cartController = useCart();
  const checkout = useCheckout(cartController.adopt);
  const [note, setNote] = useState("");
  const [confirmingClear, setConfirmingClear] = useState(false);

  const { state } = cartController;
  const checkoutState = checkout.state;
  const submitting = checkoutState.kind === "submitting";
  const outcomeUnknown = checkoutState.kind === "failed" && checkoutState.outcomeUnknown;
  // While the result of an order is unknown nothing may change: the retry must repeat exactly the same request.
  const locked = cartController.busy || submitting || outcomeUnknown || checkoutState.kind === "review";

  function body() {
    if (state.kind === "loading") {
      return (
        <output className="text-fg-muted">
          {t("loading")}
        </output>
      );
    }

    if (state.kind === "failed") {
      return state.problem === "sessionEnded" ? (
        <SessionEnded />
      ) : (
        <div className="flex flex-col gap-4">
          <ProblemNotice problem={state.problem} />
          <Button onClick={() => void cartController.reload()}>{t("unknownOutcome.retry")}</Button>
        </div>
      );
    }

    if (checkoutState.kind === "placed") {
      const { order } = checkoutState;
      return (
        <section aria-labelledby="placed-heading" className="flex flex-col gap-4 rounded-2xl border border-brand bg-surface p-5">
          <h2 id="placed-heading" className="text-xl font-semibold text-fg">
            <output>{t("placed.heading")}</output>
          </h2>
          <p className="text-fg-muted">{t("placed.hint", { orderNo: order.orderNo })}</p>
          <div>
            <FulfillmentBadge status={order.fulfillmentStatus} />
          </div>
          <p className="flex items-baseline justify-between text-lg font-semibold text-fg">
            <span>{t("placed.total")}</span>
            <span>{money(order.amounts.grossMinor, order.currency)}</span>
          </p>
          <Link href={routes.order(order.orderId)} className={LINK_BUTTON}>
            {t("placed.track")}
          </Link>
        </section>
      );
    }

    const { cart } = state;
    if (cart.items.length === 0) {
      return (
        <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-6">
          <h2 className="text-xl font-semibold text-fg">{t("empty.heading")}</h2>
          <p className="text-fg-muted">{t("empty.hint")}</p>
          <Link href={routes.menu} className={LINK_BUTTON}>
            {t("empty.toMenu")}
          </Link>
        </section>
      );
    }

    const currency = cart.currency ?? "TRY";

    return (
      <>
        {cartController.problem ? <ProblemNotice problem={cartController.problem} /> : null}

        <ul aria-label={t("listLabel")} className="flex flex-col gap-3">
          {cart.items.map((item) => (
            <CartLine
              key={item.cartItemId}
              item={item}
              currency={currency}
              disabled={locked}
              onQuantity={(quantity) => void cartController.setQuantity(item.cartItemId, quantity)}
              onRemove={() => void cartController.remove(item.cartItemId)}
            />
          ))}
        </ul>

        {confirmingClear ? (
          <div className="flex flex-wrap gap-3">
            <Button
              className={`!w-auto ${QUIET_BUTTON}`}
              disabled={locked}
              onClick={() => {
                setConfirmingClear(false);
                void cartController.clear();
              }}
            >
              {t("clearConfirm")}
            </Button>
            <Button className={`!w-auto ${QUIET_BUTTON}`} onClick={() => setConfirmingClear(false)}>
              {t("clearKeep")}
            </Button>
          </div>
        ) : (
          <div>
            <Button className={`!w-auto ${QUIET_BUTTON}`} disabled={locked} onClick={() => setConfirmingClear(true)}>
              {t("clear")}
            </Button>
          </div>
        )}

        {checkoutState.kind === "review" ? (
          <PriceChangeReview
            details={checkoutState.details}
            pending={submitting}
            onAccept={() => void checkout.acceptChangedPrices(note)}
            onDecline={checkout.dismiss}
          />
        ) : (
          <CartSummary
            cart={cart}
            checkout={checkout}
            locked={locked}
            note={note}
            onNoteChange={setNote}
          />
        )}
      </>
    );
  }

  return (
    <CustomerShell>
      <h1 className="text-2xl font-semibold text-fg">{t("heading")}</h1>
      {body()}
    </CustomerShell>
  );
}
