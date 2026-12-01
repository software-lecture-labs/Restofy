"use client";

import { useTranslations } from "next-intl";
import type { ProblemKind } from "../model/problem";

type ProblemNoticeProps = Readonly<{ problem: ProblemKind; retryAfterSeconds?: number }>;

/** A refused or failed action in words the customer can act on. It is announced to screen readers at once. */
export function ProblemNotice({ problem, retryAfterSeconds }: ProblemNoticeProps) {
  const t = useTranslations("order.problems");
  const text =
    problem === "rateLimited" && retryAfterSeconds ? t("rateLimitedAfter", { seconds: retryAfterSeconds }) : t(problem);

  return (
    <p role="alert" className="rounded-2xl border border-danger bg-surface px-4 py-3 text-sm text-danger">
      {text}
    </p>
  );
}
