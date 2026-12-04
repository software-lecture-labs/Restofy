"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { ActionButton } from "@/shared/components/ui/action-button";
import { ConfirmDialog } from "@/shared/components/ui/confirm-dialog";
import { ProblemNotice } from "@/shared/components/ui/problem-notice";
import type { Problem } from "@/shared/lib/api";
import { answerOrderCancellation } from "../api/kitchen-api";
import type { CancellationAnswer, CancellationRequest, KitchenOrderDetail, OrderCancellation } from "../model/types";
import { CancellationRequestDialog } from "./cancellation-request-dialog";
import { useCommandProblemText, useKitchen, useReasonName } from "./kitchen-context";

type CancellationSectionProps = Readonly<{
  detail: KitchenOrderDetail;
  requests: readonly CancellationRequest[] | null;
  confirmations: readonly OrderCancellation[] | null;
  problem: Problem | null;
  onChanged: () => void;
  onRetry: () => void;
}>;

/**
 * Both directions of a cancellation, side by side and never merged into the order's state: the kitchen asks the Order
 * service to cancel, or the Order service asks the kitchen to agree. Only the Order service cancels an order.
 */
export function CancellationSection({ detail, requests, confirmations, problem, onChanged, onRetry }: CancellationSectionProps) {
  const t = useTranslations("kitchen.cancellation");
  const { canAct } = useKitchen();
  const [asking, setAsking] = useState(false);

  const preparing = detail.status === "WAITING" || detail.status === "PREPARING";
  const pendingRequest = requests?.some(({ status }) => status === "REQUESTED") ?? false;
  const awaitingAnswer = confirmations?.some(isAwaitingKitchen) ?? false;
  const known = requests !== null && confirmations !== null;
  const blocked = blockedBecause(preparing, pendingRequest, awaitingAnswer);

  return (
    <section aria-labelledby={`cancellation-${detail.orderId}`} className="flex flex-col gap-3">
      <h3
        id={`cancellation-${detail.orderId}`}
        className="text-sm font-semibold tracking-wide text-fg-muted uppercase"
      >
        {t("title")}
      </h3>

      {problem && <ProblemNotice problem={problem} onRetry={onRetry} />}

      {confirmations?.map((confirmation) => (
        <OrderQuestion key={confirmation.cancellationId} detail={detail} confirmation={confirmation} onChanged={onChanged} />
      ))}
      {requests?.map((request) => <KitchenRequest key={request.requestId} request={request} />)}
      {known && requests.length === 0 && confirmations.length === 0 && <p className="text-fg-muted">{t("none")}</p>}

      {canAct && known && (
        <div className="flex flex-wrap items-center gap-3">
          <ActionButton look="danger" disabled={blocked !== null} onClick={() => setAsking(true)}>
            {t("request")}
          </ActionButton>
          {blocked && <p className="text-sm text-fg-muted">{t(`blocked.${blocked}`)}</p>}
        </div>
      )}

      {asking && (
        <CancellationRequestDialog
          detail={detail}
          onClose={() => setAsking(false)}
          onSent={() => {
            setAsking(false);
            onChanged();
          }}
        />
      )}
    </section>
  );
}

/** Why a new request would be refused: the Kitchen service answers 409 in each of these cases. */
function blockedBecause(preparing: boolean, pendingRequest: boolean, awaitingAnswer: boolean) {
  if (!preparing) return "finished" as const;
  if (pendingRequest) return "pending" as const;
  if (awaitingAnswer) return "question" as const;
  return null;
}

function isAwaitingKitchen({ status, orderOutcome }: OrderCancellation): boolean {
  return status === "AWAITING_KITCHEN" && orderOutcome === null;
}

function KitchenRequest({ request }: Readonly<{ request: CancellationRequest }>) {
  const t = useTranslations("kitchen.cancellation");
  const format = useFormatter();
  const reasonName = useReasonName();

  return (
    <article className="rounded-2xl border border-line px-4 py-3">
      <p className="font-semibold">{t("kitchenRequest", { reason: reasonName(request.reasonCode) })}</p>
      {request.reasonText && <p className="mt-1 text-fg-muted">{request.reasonText}</p>}
      <p className="mt-1.5 text-sm">
        <span className="font-semibold">{t(`requestStatus.${request.status}`)}</span>
        {request.decisionReasonCode && ` · ${request.decisionReasonCode}`}
        {" · "}
        <time dateTime={request.requestedAt}>{format.dateTime(new Date(request.requestedAt), { timeStyle: "short" })}</time>
      </p>
    </article>
  );
}

function OrderQuestion({
  detail,
  confirmation,
  onChanged,
}: Readonly<{ detail: KitchenOrderDetail; confirmation: OrderCancellation; onChanged: () => void }>) {
  const t = useTranslations("kitchen.cancellation");
  const format = useFormatter();
  const { canAct, commands, notify } = useKitchen();
  const problemText = useCommandProblemText();
  const [answering, setAnswering] = useState<CancellationAnswer | null>(null);
  const open = isAwaitingKitchen(confirmation);
  // The Order service refuses an agreement once the order is ready (409); a refusal is always possible.
  const canApprove = detail.status === "WAITING" || detail.status === "PREPARING";
  const names = new Map(detail.items.map((item) => [item.orderItemId, item.productName]));

  const answer = async (decision: CancellationAnswer) => {
    const command = `answer:${confirmation.cancellationId}:${decision}`;
    const result = await commands.run(command, (key) =>
      answerOrderCancellation(detail.orderId, confirmation.cancellationId, decision, key),
    );
    if (result.ok) notify(t(`answered.${decision}`));
    else notify(problemText(result.problem), "problem");
    if (result.ok || result.problem.kind === "conflict" || result.problem.kind === "notFound") onChanged();
  };

  return (
    <article className={`rounded-2xl border px-4 py-3 ${open ? "border-danger" : "border-line"}`}>
      <p className="font-semibold">{t(`orderQuestion.${confirmation.scope}`)}</p>
      {confirmation.scope === "PARTIAL" && (
        <ul className="mt-1 list-inside list-disc text-fg-muted">
          {confirmation.items.map((item) => (
            <li key={item.orderItemId}>
              {t("partialItem", { count: item.quantity, name: names.get(item.orderItemId) ?? t("unknownItem") })}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1.5 text-sm">
        <span className="font-semibold">{answerText(t, confirmation)}</span>
        {" · "}
        {outcomeText(t, confirmation)}
        {" · "}
        <time dateTime={confirmation.requestedAt}>
          {format.dateTime(new Date(confirmation.requestedAt), { timeStyle: "short" })}
        </time>
      </p>

      {open && canAct && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {canApprove && (
            <ActionButton
              look="danger"
              disabled={commands.waitSeconds > 0}
              onClick={() => setAnswering("APPROVED")}
            >
              {t("approve")}
            </ActionButton>
          )}
          <ActionButton disabled={commands.waitSeconds > 0} onClick={() => setAnswering("REJECTED")}>
            {t("reject")}
          </ActionButton>
          {!canApprove && <p className="text-sm text-fg-muted">{t("readyCannotApprove")}</p>}
        </div>
      )}

      {answering && (
        <ConfirmDialog
          title={t(`confirm.${answering}.title`)}
          text={t(`confirm.${answering}.text`)}
          confirmLabel={t(answering === "APPROVED" ? "approve" : "reject")}
          cancelLabel={t("confirm.cancel")}
          look={answering === "APPROVED" ? "danger" : "primary"}
          onConfirm={() => answer(answering)}
          onClose={() => setAnswering(null)}
        />
      )}
    </article>
  );
}

type SectionText = ReturnType<typeof useTranslations<"kitchen.cancellation">>;

function answerText(t: SectionText, { status }: OrderCancellation): string {
  return t(`answer.${status}`);
}

/** The Order service's final word, kept apart from the kitchen's answer: the kitchen may agree and Order still refuse. */
function outcomeText(t: SectionText, { orderOutcome }: OrderCancellation): string {
  return orderOutcome === null ? t("outcome.pending") : t(`outcome.${orderOutcome}`);
}
