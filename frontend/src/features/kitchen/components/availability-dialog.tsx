"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState, type SyntheticEvent } from "react";
import { ActionButton } from "@/shared/components/ui/action-button";
import { Dialog } from "@/shared/components/ui/dialog";
import { ProblemNotice } from "@/shared/components/ui/problem-notice";
import { problemOf, type Problem } from "@/shared/lib/api";
import { readAvailability } from "../api/kitchen-api";
import { useAvailabilityChange } from "../hooks/use-availability-change";
import { closedStatuses, limits, type AvailabilityChange, type ClosedStatus, type ProductAvailability } from "../model/types";
import { useKitchen } from "./kitchen-context";

type AvailabilityDialogProps = Readonly<{
  productId: string;
  productName: string;
  onClose: () => void;
  onChanged?: () => void;
}>;

const choice =
  "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-line px-3 has-checked:border-brand has-checked:bg-surface-muted has-focus-visible:outline-2 has-focus-visible:outline-brand-text";

/**
 * Takes a product off sale (out of stock or closed for a while) or puts it back. The current state and its version are
 * read from the Menu service first; the change is made against that version, so a change someone else made meanwhile is
 * refused instead of overwritten. The chosen kind of closing is sent as its reason code (K-1 requires one); the
 * explanation is optional.
 */
export function AvailabilityDialog({ productId, productName, onClose, onChanged }: AvailabilityDialogProps) {
  const t = useTranslations("kitchen.availability");
  const { commands } = useKitchen();
  const availability = useAvailabilityChange();
  const textId = useId();
  const [current, setCurrent] = useState<ProductAvailability | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [status, setStatus] = useState<ClosedStatus>("OUT_OF_STOCK");
  const [text, setText] = useState("");

  const latest = useRef(0);
  const read = useCallback((): Promise<void> => {
    const request = ++latest.current;
    return readAvailability(productId).then(
      (answer) => {
        if (request !== latest.current) return;
        setCurrent(answer);
        setProblem(null);
      },
      (error: unknown) => {
        if (request === latest.current) setProblem(problemOf(error));
      },
    );
  }, [productId]);

  const readAgain = () => {
    setProblem(null);
    setCurrent(null);
    void read();
  };

  useEffect(() => {
    void read();
  }, [read]);

  const wanted: AvailabilityChange | null = current && {
    status: current.status === "AVAILABLE" ? status : "AVAILABLE",
    ...(current.status === "AVAILABLE" ? { reasonCode: status } : {}),
    ...(current.status === "AVAILABLE" && text.trim() ? { reasonText: text.trim() } : {}),
    expectedVersion: current.version,
  };
  const busy = wanted !== null && availability.running(productId, wanted);

  const submit = async (event: SyntheticEvent<HTMLFormElement, SubmitEvent>) => {
    event.preventDefault();
    if (!wanted || busy) return;
    const result = await availability.change(productId, productName, wanted);
    if (result.ok) { onChanged?.(); onClose(); }
    else if (result.problem.kind === "conflict") void read();
  };

  return (
    <Dialog title={t("title", { name: productName })} closeLabel={t("dismiss")} busy={busy} onClose={onClose}>
      {problem && <ProblemNotice problem={problem} onRetry={readAgain} />}
      {!current && !problem && <output className="block text-fg-muted">{t("reading")}</output>}

      {current && (
        <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
          <p className="text-fg-muted">{t("now", { status: t(`status.${current.status}`) })}</p>

          {current.status === "AVAILABLE" ? (
            <>
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-1.5 text-sm font-semibold">{t("kind")}</legend>
                {closedStatuses.map((code) => (
                  <label key={code} className={choice}>
                    <input
                      type="radio"
                      name="availability"
                      value={code}
                      checked={status === code}
                      onChange={() => setStatus(code)}
                      className="size-4 accent-brand"
                    />
                    {t(`status.${code}`)}
                  </label>
                ))}
              </fieldset>
              <div>
                <label htmlFor={textId} className="text-sm font-semibold">
                  {t("explanation")}
                </label>
                <input
                  id={textId}
                  value={text}
                  maxLength={limits.closingText}
                  aria-describedby={`${textId}-hint`}
                  onChange={(event) => setText(event.target.value)}
                  className="mt-[5px] h-[46px] w-full rounded-[14px] border border-line bg-surface-muted px-3.5 text-base text-fg caret-brand-text focus:outline-2 focus:outline-brand-text"
                />
                <p id={`${textId}-hint`} className="mt-1 text-sm text-fg-muted">
                  {t("explanationHint")}
                </p>
              </div>
            </>
          ) : (
            <p>{t("reopenText")}</p>
          )}

          <div className="flex gap-2 *:min-h-12 *:flex-1">
            <ActionButton aria-disabled={busy || undefined} onClick={busy ? undefined : onClose}>
              {t("cancel")}
            </ActionButton>
            <ActionButton
              type="submit"
              look={current.status === "AVAILABLE" ? "danger" : "primary"}
              aria-disabled={busy || commands.waitSeconds > 0 || undefined}
              className="aria-disabled:opacity-60"
            >
              {submitLabel(t, current, busy)}
            </ActionButton>
          </div>
        </form>
      )}
    </Dialog>
  );
}

function submitLabel(
  t: ReturnType<typeof useTranslations<"kitchen.availability">>,
  current: ProductAvailability,
  busy: boolean,
): string {
  if (busy) return t("sending");
  return current.status === "AVAILABLE" ? t("closeSubmit") : t("reopen");
}
