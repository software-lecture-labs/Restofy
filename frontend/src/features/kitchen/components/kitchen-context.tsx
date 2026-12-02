"use client";

import { useTranslations } from "next-intl";
import { createContext, use } from "react";
import { useProblemText } from "@/shared/hooks/use-problem-text";
import type { Problem } from "@/shared/lib/api";
import type { KitchenCommands } from "../hooks/use-kitchen-commands";
import { cancellationReasons, type CancellationReason } from "../model/types";

function isCancellationReason(code: string): code is CancellationReason {
  return (cancellationReasons as readonly string[]).includes(code);
}

/** Names the kitchen's cancellation reasons; a code the kitchen does not know is shown as it came. */
export function useReasonName(): (code: string) => string {
  const t = useTranslations("kitchen.reasons");
  return (code) => (isCancellationReason(code) ? t(code) : code);
}

export interface KitchenTools {
  /**
   * Only the kitchen staff change anything; an administrator reads. This only leaves out buttons that would be refused:
   * the Kitchen service checks the role of every command itself.
   */
  canAct: boolean;
  commands: KitchenCommands;
  /** A short message about what has just happened. */
  notify: (text: string, kind?: "done" | "problem") => void;
}

const KitchenContext = createContext<KitchenTools | null>(null);

export const KitchenProvider = KitchenContext.Provider;

export function useKitchen(): KitchenTools {
  const tools = use(KitchenContext);
  if (!tools) throw new Error("useKitchen must be used inside KitchenProvider");
  return tools;
}

/**
 * Explains why a command was not carried out. A conflict means the order or product changed meanwhile (another person,
 * another screen or the Order service); the caller reads it again, so the person sees what holds now.
 */
export function useCommandProblemText(): (problem: Problem) => string {
  const t = useTranslations("kitchen.problems");
  const textOf = useProblemText();
  return (problem) => {
    if (problem.kind === "conflict") return t("changed");
    if (problem.kind === "notFound") return t("gone");
    if (problem.kind === "forbidden") return t("forbidden");
    if (problem.kind === "unexpected") return t("refused");
    return textOf(problem);
  };
}
