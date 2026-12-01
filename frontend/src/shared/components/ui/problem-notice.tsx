"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useProblemText } from "@/shared/hooks/use-problem-text";
import type { Problem } from "@/shared/lib/api";
import { ActionButton } from "./action-button";

/** Says why something could not be read and offers the way on. Repeating does not help a signed-out person. */
export function ProblemNotice({ problem, onRetry }: Readonly<{ problem: Problem; onRetry?: () => void }>) {
  const t = useTranslations("problems");
  const textOf = useProblemText();

  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-2xl border border-danger px-4 py-3"
    >
      <p className="min-w-0 flex-1 basis-60">{textOf(problem)}</p>
      {problem.kind === "signedOut" ? (
        <Link
          href="/login"
          className="inline-flex min-h-11 items-center rounded-[14px] border border-line px-3.5 font-medium hover:border-brand hover:text-brand-text focus-visible:outline-2 focus-visible:outline-brand-text"
        >
          {t("signIn")}
        </Link>
      ) : (
        onRetry && <ActionButton onClick={onRetry}>{t("retry")}</ActionButton>
      )}
    </div>
  );
}
