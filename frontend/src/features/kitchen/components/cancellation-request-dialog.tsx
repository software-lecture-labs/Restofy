"use client";

import { useTranslations } from "next-intl";
import { useId, useState, type SyntheticEvent } from "react";
import { ActionButton } from "@/shared/components/ui/action-button";
import { Dialog } from "@/shared/components/ui/dialog";
import { requestCancellation } from "../api/kitchen-api";
import {
  cancellationReasons,
  limits,
  type CancellationReason,
  type CancellationRequestInput,
  type KitchenOrderDetail,
} from "../model/types";
import { useCommandProblemText, useKitchen, useReasonName } from "./kitchen-context";

type CancellationRequestDialogProps = Readonly<{
  detail: KitchenOrderDetail;
  onClose: () => void;
  /** The request was recorded, or the order changed meanwhile: it is read again either way. */
  onSent: () => void;
}>;

const choice =
  "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-line px-3 has-checked:border-brand has-checked:bg-surface-muted has-focus-visible:outline-2 has-focus-visible:outline-brand-text";

/**
 * Asks the Order service to cancel the whole order. Nothing is cancelled by this: the order keeps its state until the
 * Order service decides. The explanation of OTHER goes to the Order service, where the order's guest can read it; the
 * note of every other reason stays in the kitchen.
 */
export function CancellationRequestDialog({ detail, onClose, onSent }: CancellationRequestDialogProps) {
  const t = useTranslations("kitchen.requestDialog");
  const reasonName = useReasonName();
  const { commands, notify } = useKitchen();
  const problemText = useCommandProblemText();
  const textId = useId();
  const [reason, setReason] = useState<CancellationReason | null>(null);
  const [text, setText] = useState("");
  const [stockItem, setStockItem] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const isOther = reason === "OTHER";
  const maxText = isOther ? limits.otherReasonText : limits.noteText;
  const input = toInput(detail, reason, text, stockItem);
  const command = `cancel:${detail.orderId}:${JSON.stringify(input)}`;
  const busy = commands.running(command);

  const submit = async (event: SyntheticEvent<HTMLFormElement, SubmitEvent>) => {
    event.preventDefault();
    if (busy) return;
    if (!input) {
      setError(reason === null ? t("reasonMissing") : t("explanationMissing"));
      return;
    }
    setError(null);
    setFailure(null);
    const result = await commands.run(command, (key) => requestCancellation(detail.orderId, input, key));
    if (result.ok) {
      notify(t("sent"));
      onSent();
      return;
    }
    setFailure(problemText(result.problem));
    if (result.problem.kind === "conflict" || result.problem.kind === "notFound") {
      notify(problemText(result.problem), "problem");
      onSent();
    }
  };

  return (
    <Dialog title={t("title", { table: detail.tableNumber })} closeLabel={t("close")} busy={busy} onClose={onClose}>
      <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
        <p className="text-fg-muted">{t("text")}</p>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 text-sm font-semibold">{t("reason")}</legend>
          {cancellationReasons.map((code) => (
            <label key={code} className={choice}>
              <input
                type="radio"
                name="reason"
                value={code}
                checked={reason === code}
                onChange={() => setReason(code)}
                className="size-4 accent-brand"
              />
              {reasonName(code)}
            </label>
          ))}
        </fieldset>

        {reason === "OUT_OF_STOCK" && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 text-sm font-semibold">{t("stockItem")}</legend>
            <label className={choice}>
              <input
                type="radio"
                name="stock"
                value=""
                checked={stockItem === ""}
                onChange={() => setStockItem("")}
                className="size-4 accent-brand"
              />
              {t("stockItemNone")}
            </label>
            {detail.items.map((item) => (
              <label key={item.orderItemId} className={choice}>
                <input
                  type="radio"
                  name="stock"
                  value={item.orderItemId}
                  checked={stockItem === item.orderItemId}
                  onChange={() => setStockItem(item.orderItemId)}
                  className="size-4 accent-brand"
                />
                {item.productName}
              </label>
            ))}
          </fieldset>
        )}

        <div>
          <label htmlFor={textId} className="text-sm font-semibold">
            {isOther ? t("explanation") : t("note")}
          </label>
          <textarea
            id={textId}
            value={text}
            maxLength={maxText}
            rows={3}
            required={isOther}
            aria-describedby={`${textId}-hint`}
            onChange={(event) => setText(event.target.value)}
            className="mt-[5px] w-full rounded-[14px] border border-line bg-surface-muted px-3.5 py-2.5 text-base text-fg caret-brand-text focus:outline-2 focus:outline-brand-text"
          />
          <p id={`${textId}-hint`} className="mt-1 text-sm text-fg-muted">
            {isOther ? t("explanationHint", { max: maxText }) : t("noteHint", { max: maxText })}
          </p>
        </div>

        {(error ?? failure) && (
          <p role="alert" className="text-sm text-danger">
            {error ?? failure}
          </p>
        )}

        <div className="flex gap-2 *:min-h-12 *:flex-1">
          <ActionButton aria-disabled={busy || undefined} onClick={busy ? undefined : onClose}>
            {t("cancel")}
          </ActionButton>
          <ActionButton
            type="submit"
            look="danger"
            aria-disabled={busy || commands.waitSeconds > 0 || undefined}
            className="aria-disabled:opacity-60"
          >
            {busy ? t("sending") : t("submit")}
          </ActionButton>
        </div>
      </form>
    </Dialog>
  );
}

/** The request as the Kitchen service reads it, or null while the person has not said enough. */
function toInput(
  detail: KitchenOrderDetail,
  reason: CancellationReason | null,
  text: string,
  stockItem: string,
): CancellationRequestInput | null {
  if (reason === null) return null;
  const trimmed = text.trim();
  if (reason === "OTHER" && (trimmed.length === 0 || trimmed.length > limits.otherReasonText)) return null;
  const input: CancellationRequestInput = { reasonCode: reason };
  if (trimmed) input.reasonText = trimmed;
  const item = reason === "OUT_OF_STOCK" ? detail.items.find(({ orderItemId }) => orderItemId === stockItem) : undefined;
  if (item) {
    input.productId = item.productId;
    input.orderItemId = item.orderItemId;
  }
  return input;
}
