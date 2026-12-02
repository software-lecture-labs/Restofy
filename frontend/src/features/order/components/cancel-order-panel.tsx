"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/shared/components/ui/button";
import { MAX_TEXT_LENGTH } from "../config/limits";
import { useCancelOrder } from "../hooks/use-cancel-order";
import {
  CANCELLATION_REASON_CODES,
  type CancelOrderInput,
  type CancellationReasonCode,
  type OrderDetail,
} from "../model/types";
import { ProblemNotice } from "./problem-notice";

type CancelOrderPanelProps = Readonly<{
  order: OrderDetail;
  /** Called once the cancellation went through, so the order and its history are read again. */
  onDone: () => void;
}>;

type Scope = "all" | "items";

const QUIET_BUTTON = "!bg-surface-muted !text-fg !shadow-none border border-line hover:!border-brand";
const FIELD =
  "w-full rounded-2xl border border-line bg-surface-muted px-4 py-3 text-base text-fg focus:border-brand focus:outline-none disabled:opacity-60";

/**
 * Cancelling the order, in two steps: the customer states what and why, then confirms. Which orders can still be
 * cancelled is the server's call; the panel is only offered while the order has not become READY, and a refusal is
 * explained when it comes. A cancellation of an order that is already being prepared is only a request until the kitchen
 * confirms it, and the screen says so instead of claiming the order is cancelled.
 */
export function CancelOrderPanel({ order, onDone }: CancelOrderPanelProps) {
  const t = useTranslations("order.cancel");
  const cancel = useCancelOrder(order.orderId);
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<Scope>("all");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [codes, setCodes] = useState<CancellationReasonCode[]>([]);
  const [text, setText] = useState("");
  const [itemsMissing, setItemsMissing] = useState(false);
  const reported = useRef(false);

  const { state } = cancel;
  const cancellable = order.items.filter((item) => item.remainingQuantity > 0);
  const submitting = state.kind === "submitting";
  const outcomeUnknown = state.kind === "failed" && state.outcomeUnknown;
  const locked = submitting || outcomeUnknown;

  useEffect(() => {
    if (state.kind === "done" && !reported.current) {
      reported.current = true;
      onDone();
    }
  }, [state, onDone]);

  if (order.fulfillmentStatus === "CANCELLED") return null;

  if (order.fulfillmentStatus !== "RECEIVED" && order.fulfillmentStatus !== "PREPARING") {
    return <p className="text-sm text-fg-muted">{t("notPossible")}</p>;
  }

  if (state.kind === "done") {
    return (
      <p role="status" className="rounded-2xl border border-brand bg-surface px-4 py-3 text-fg">
        {state.cancellation.status === "APPLIED" ? t("applied") : t("requested")}
      </p>
    );
  }

  if (!open) {
    return (
      <div>
        <Button className={`!w-auto ${QUIET_BUTTON}`} onClick={() => setOpen(true)}>
          {t("open")}
        </Button>
      </div>
    );
  }

  function request(): CancelOrderInput | null {
    const reason = {
      ...(codes.length > 0 ? { reasonCodes: codes } : {}),
      ...(text.trim() === "" ? {} : { reasonText: text.trim() }),
    };
    if (scope === "all") return { cancelAll: true, ...reason };
    const items = cancellable
      .map((item) => ({ orderItemId: item.orderItemId, quantity: quantities[item.orderItemId] ?? 0 }))
      .filter((item) => item.quantity > 0);
    return items.length === 0 ? null : { items, ...reason };
  }

  function submit() {
    const input = request();
    setItemsMissing(input === null);
    if (input) void cancel.submit(input);
  }

  function toggle(code: CancellationReasonCode) {
    setCodes((current) => (current.includes(code) ? current.filter((value) => value !== code) : [...current, code]));
  }

  return (
    <section aria-labelledby="cancel-heading" className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5">
      <h2 id="cancel-heading" className="text-lg font-semibold text-fg">
        {t("heading")}
      </h2>
      <p className="text-sm text-fg-muted">{t("hint")}</p>

      <fieldset disabled={locked} className="flex flex-col gap-2">
        <legend className="mb-1 font-semibold text-fg">{t("scope.legend")}</legend>
        {(["all", "items"] as const).map((option) => (
          <label key={option} className="flex min-h-11 items-center gap-3 text-fg">
            <input type="radio" name="cancel-scope" checked={scope === option} onChange={() => setScope(option)} className="size-5 accent-[var(--brand)]" />
            {t(`scope.${option}`)}
          </label>
        ))}
      </fieldset>

      {scope === "items" ? (
        <ul className="flex flex-col gap-3">
          {cancellable.map((item) => (
            <li key={item.orderItemId} className="flex items-center justify-between gap-3">
              <label htmlFor={`cancel-${item.orderItemId}`} className="text-fg [overflow-wrap:anywhere]">
                {t("quantity", { name: item.name })}
              </label>
              <select
                id={`cancel-${item.orderItemId}`}
                disabled={locked}
                value={quantities[item.orderItemId] ?? 0}
                onChange={(event) => setQuantities((current) => ({ ...current, [item.orderItemId]: Number(event.target.value) }))}
                className="h-11 rounded-xl border border-line bg-surface-muted px-3 text-fg"
              >
                {Array.from({ length: item.remainingQuantity + 1 }, (_, count) => (
                  <option key={count} value={count}>
                    {count}
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ul>
      ) : null}
      {itemsMissing ? (
        <p role="alert" className="text-sm text-danger">
          {t("noItems")}
        </p>
      ) : null}

      <fieldset disabled={locked} className="flex flex-col gap-1">
        <legend className="mb-1 font-semibold text-fg">{t("reasons.legend")}</legend>
        {CANCELLATION_REASON_CODES.map((code) => (
          <label key={code} className="flex min-h-11 items-center gap-3 text-fg">
            <input type="checkbox" checked={codes.includes(code)} onChange={() => toggle(code)} className="size-5 accent-[var(--brand)]" />
            {t(`reasons.${code}`)}
          </label>
        ))}
      </fieldset>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="cancel-text" className="text-sm font-semibold text-fg">
          {t("text.label")}
        </label>
        <textarea
          id="cancel-text"
          rows={2}
          maxLength={MAX_TEXT_LENGTH}
          value={text}
          disabled={locked}
          aria-describedby="cancel-text-hint"
          onChange={(event) => setText(event.target.value)}
          className={FIELD}
        />
        <p id="cancel-text-hint" className="text-sm text-fg-muted">
          {t("text.hint", { max: MAX_TEXT_LENGTH })}
        </p>
      </div>

      {state.kind === "failed" && !state.outcomeUnknown ? (
        <ProblemNotice problem={state.problem} retryAfterSeconds={state.retryAfterSeconds} />
      ) : null}

      {outcomeUnknown ? (
        <div role="alert" className="flex flex-col gap-3 rounded-2xl border border-danger p-4">
          <h3 className="font-semibold text-fg">{t("unknownOutcome.heading")}</h3>
          <p className="text-sm text-fg-muted">{t("unknownOutcome.hint")}</p>
          <Button onClick={submit}>{t("unknownOutcome.retry")}</Button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <Button onClick={submit} disabled={submitting}>
            {submitting ? t("submitting") : t("submit")}
          </Button>
          <Button className={QUIET_BUTTON} disabled={submitting} onClick={() => setOpen(false)}>
            {t("keep")}
          </Button>
        </div>
      )}
    </section>
  );
}
