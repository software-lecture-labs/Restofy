import { useTranslations } from "next-intl";
import { useCallback } from "react";
import { useProblemText } from "@/shared/hooks/use-problem-text";
import { knownCodeOf, type WaiterProblem } from "../model/problems";

/** Explains a refusal of the Waiter API by its code when the panel knows it, else by its general kind. */
export function useWaiterProblemText(): (problem: WaiterProblem) => string {
  const t = useTranslations("waiter.codes");
  const general = useProblemText();
  return useCallback(
    (problem) => {
      const code = knownCodeOf(problem);
      if (problem.kind === "rateLimited" || problem.kind === "signedOut" || problem.kind === "offline") {
        return general(problem);
      }
      return code ? t(code) : general(problem);
    },
    [t, general],
  );
}
