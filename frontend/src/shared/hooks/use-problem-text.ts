import { useTranslations } from "next-intl";
import type { Problem } from "@/shared/lib/api";

/** Explains a failed request in the language of the person. */
export function useProblemText(): (problem: Problem) => string {
  const t = useTranslations("problems");
  return ({ kind, retryAfter }) =>
    kind === "rateLimited" && retryAfter !== undefined ? t("rateLimitedFor", { seconds: retryAfter }) : t(kind);
}
