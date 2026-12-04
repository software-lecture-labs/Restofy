"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { ActionButton } from "@/shared/components/ui/action-button";
import { Dialog } from "@/shared/components/ui/dialog";
import { InputField } from "@/shared/components/ui/input-field";
import { useTableTitle } from "../hooks/use-table-title";
import { useWaiterProblemText } from "../hooks/use-waiter-problem-text";
import { isKnownBlocker, type WaiterProblem } from "../model/problems";
import type { TableSummary } from "../model/types";
import { useWaiter } from "./waiter-context";

/** QR's limit, counted in UTF-16 units like the input counts them. */
const REASON_MAX = 300;
/** Control characters are what the service refuses in a one-line reason. */
const CONTROL = /[\u0000-\u001f\u007f]/;

/**
 * Asks before the table is closed: the main session and every guest session end and the table waits for cleaning.
 * QR decides whether that is allowed now (orders and payment); a refusal and its reasons stay in this window.
 */
export function CloseTableDialog({ table, onClose }: Readonly<{ table: TableSummary; onClose: () => void }>) {
  const t = useTranslations("waiter.close");
  const tb = useTranslations("waiter.blockers");
  const titleOf = useTableTitle();
  const textOf = useWaiterProblemText();
  const { actions } = useWaiter();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<WaiterProblem | null>(null);
  const invalid = CONTROL.test(reason) ? t("reasonInvalid") : undefined;

  const confirm = async () => {
    if (busy || invalid) return;
    setBusy(true);
    setProblem(null);
    const outcome = await actions.close(table, reason);
    setBusy(false);
    if (outcome.ok && outcome.value.status !== "REJECTED") onClose();
    else if (!outcome.ok) setProblem(outcome.problem);
  };

  const blockers = problem?.blockers ?? [];
  return (
    <Dialog title={t("title", { table: titleOf(table) })} busy={busy} onClose={onClose}>
      <p className="mb-3.5 text-fg-muted">{t("text")}</p>
      <InputField
        label={t("reason")}
        value={reason}
        maxLength={REASON_MAX}
        onChange={(event) => setReason(event.target.value)}
        error={invalid}
        autoComplete="off"
        className="mb-1"
      />
      <p className="mb-3.5 text-sm text-fg-muted">{t("reasonHint", { max: REASON_MAX })}</p>
      {problem && (
        <div role="alert" className="mb-3.5 rounded-2xl border border-danger px-4 py-3">
          <p>{textOf(problem)}</p>
          {blockers.length > 0 && (
            <ul className="mt-2 list-disc ps-5 text-sm">
              {blockers.map((blocker) => (
                <li key={blocker}>{isKnownBlocker(blocker) ? tb(blocker) : tb("other")}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="mt-2 flex gap-2 *:min-h-12 *:flex-1">
        <ActionButton aria-disabled={busy || undefined} onClick={busy ? undefined : onClose} className="aria-disabled:opacity-60">
          {t("cancel")}
        </ActionButton>
        <ActionButton
          look="danger"
          aria-disabled={busy || invalid !== undefined || undefined}
          onClick={() => void confirm()}
          className="aria-disabled:opacity-60"
        >
          {busy ? t("closing") : t("confirm")}
        </ActionButton>
      </div>
    </Dialog>
  );
}
