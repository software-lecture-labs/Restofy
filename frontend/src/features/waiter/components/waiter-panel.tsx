"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useMemo, useState, type ReactNode } from "react";
import { useStaffRole } from "@/features/auth";
import { EmptyState } from "@/shared/components/ui/empty-state";
import { IconButton } from "@/shared/components/ui/icon-button";
import { ProblemNotice } from "@/shared/components/ui/problem-notice";
import { Toast } from "@/shared/components/ui/toast";
import { useToast } from "@/shared/hooks/use-toast";
import { useWaiterActions } from "../hooks/use-waiter-actions";
import { useWaiterBoard } from "../hooks/use-waiter-board";
import { useWaiterProblemText } from "../hooks/use-waiter-problem-text";
import { knownCodeOf } from "../model/problems";
import { WaiterProvider } from "./waiter-context";
import { WaiterNav } from "./waiter-nav";
import "../styles/waiter.css";

const REFRESH_ICON = ["M20 11a8 8 0 1 0-2.3 6.3", "M20 5v6h-6"];

/**
 * The frame of the waiter's screens. Only a waiter is let in, as the Waiter API refuses every other role anyway; the
 * check here only spares them a screen of refusals.
 */
export function WaiterPanel({ children }: Readonly<{ children: ReactNode }>) {
  const t = useTranslations("waiter");
  const role = useStaffRole();
  if (role !== "WAITER") return <EmptyState text={t("onlyWaiters")} />;
  return <WaiterBoardFrame>{children}</WaiterBoardFrame>;
}

function WaiterBoardFrame({ children }: Readonly<{ children: ReactNode }>) {
  const t = useTranslations("waiter");
  const format = useFormatter();
  const board = useWaiterBoard();
  const [message, show] = useToast();
  const actions = useWaiterActions({ refresh: board.refresh, notify: show });
  const [hosted, setHosted] = useState(false);
  const value = useMemo(() => ({ board, actions, message, hostMessages: setHosted }), [board, actions, message]);
  const textOf = useWaiterProblemText();
  const { problem, updatedAt, loading, refresh } = board;

  return (
    <WaiterProvider value={value}>
      <div className="w-panel flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <WaiterNav />
          <div className="flex items-center gap-1 text-sm text-fg-muted">
            {updatedAt !== null && (
              <span className="inline-flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className={`size-2.5 rounded-full ${problem ? "bg-danger" : "bg-[var(--w-ready-line)] motion-safe:animate-pulse"}`}
                />
                {t("updatedAt", { time: format.dateTime(new Date(updatedAt), { hour: "2-digit", minute: "2-digit", second: "2-digit" }) })}
              </span>
            )}
            <IconButton icon={REFRESH_ICON} label={t("refresh")} busy={loading} onClick={() => void refresh()} />
          </div>
        </div>
        {problem &&
          (knownCodeOf(problem) ? (
            <p role="alert" className="rounded-2xl border border-danger px-4 py-3">
              {textOf(problem)}
            </p>
          ) : (
            <ProblemNotice problem={problem} onRetry={() => void refresh()} />
          ))}
        {children}
      </div>
      {!hosted && <Toast message={message} />}
    </WaiterProvider>
  );
}
