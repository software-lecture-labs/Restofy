import { ApiError, problemOf, type Problem } from "@/shared/lib/api";

/**
 * A failed Waiter request as a screen needs it: the general kind of the shared client, the stable code of the Waiter
 * API when it gave one, and for a command the id it was recorded under and what blocked it.
 */
export type WaiterProblem = Problem &
  Readonly<{ status: number; code?: string; commandId?: string; blockers?: readonly string[] }>;

export function waiterProblemOf(error: unknown): WaiterProblem {
  const problem = problemOf(error);
  if (!(error instanceof ApiError)) return { ...problem, status: -1 };
  const { commandId, blockers } = error.details ?? {};
  return {
    ...problem,
    status: error.status,
    ...(error.code && { code: error.code }),
    ...(typeof commandId === "string" && { commandId }),
    ...(Array.isArray(blockers) && { blockers: blockers.filter((blocker): blocker is string => typeof blocker === "string") }),
  };
}

/**
 * Whether the service may have carried out a command although no clear answer arrived: no answer at all, a server
 * failure, or one of the codes the API uses for exactly that. Such a command is never sent again under a new key.
 */
export function isUncertain(problem: WaiterProblem): boolean {
  if (problem.code?.endsWith("_RESULT_UNKNOWN")) return true;
  if (problem.code === "SERVE_IN_PROGRESS" || problem.code === "COMMAND_IN_PROGRESS") return true;
  if (problem.code) return false;
  return problem.status === 0 || problem.status >= 500;
}

/** The codes the panel can explain on its own; for any other the general text of its kind is used. */
export const knownCodes = [
  "VERSION_CONFLICT",
  "CALL_ALREADY_CLAIMED",
  "CALL_ALREADY_RESOLVED",
  "INVALID_TRANSITION",
  "IDEMPOTENCY_KEY_REUSED",
  "CALL_NOT_FOUND",
  "TABLE_NOT_FOUND",
  "ORDER_NOT_FOUND",
  "SESSION_NOT_FOUND",
  "SERVE_COMMAND_NOT_FOUND",
  "TABLE_COMMAND_NOT_FOUND",
  "ORDER_NOT_READY",
  "ORDER_CANCELLED",
  "ORDER_ALREADY_SERVED",
  "ORDER_VERSION_CONFLICT",
  "ORDER_SESSION_MISMATCH",
  "ORDER_NOT_DELIVERABLE",
  "ORDER_COMMAND_CONFLICT",
  "ORDER_REJECTED",
  "SERVE_IN_PROGRESS",
  "SERVE_RESULT_UNKNOWN",
  "SESSION_NOT_OPEN",
  "SESSION_VERSION_CONFLICT",
  "SESSION_ALREADY_CLOSED",
  "SESSION_TABLE_MISMATCH",
  "CLOSURE_BLOCKED",
  "TABLE_VERSION_CONFLICT",
  "TABLE_NOT_CLEANING",
  "TABLE_SESSION_ACTIVE",
  "COMMAND_CONFLICT",
  "QR_REJECTED",
  "CLOSE_ALREADY_OPEN",
  "CLEAN_ALREADY_OPEN",
  "CLOSE_NOT_COMPLETED",
  "COMMAND_IN_PROGRESS",
  "CLOSE_RESULT_UNKNOWN",
  "CLEAN_RESULT_UNKNOWN",
  "ACCESS_DENIED",
  "DEPENDENCY_REJECTED",
  "DEPENDENCY_BAD_RESPONSE",
  "DEPENDENCY_UNAVAILABLE",
  "DEPENDENCY_TIMEOUT",
  "DEPENDENCY_RATE_LIMITED",
  "TABLE_SNAPSHOT_LIMIT_EXCEEDED",
  "RATE_LIMIT_UNAVAILABLE",
] as const;

export type KnownCode = (typeof knownCodes)[number];

export function knownCodeOf(problem: WaiterProblem): KnownCode | null {
  return (knownCodes as readonly string[]).includes(problem.code ?? "") ? (problem.code as KnownCode) : null;
}

/** Reasons QR gives for refusing a closure, plus the reconciliation note of a closure that did happen. */
export const knownBlockers = [
  "ORDER_IN_PREPARATION",
  "ORDER_AWAITING_SERVICE",
  "UNPAID_BALANCE",
  "PAYMENT_IN_PROGRESS",
  "PAYMENT_OUTCOME_UNKNOWN",
  "REFUND_PENDING",
  "SETTLEMENT_UNVERIFIED",
  "ORDER_ADMISSION_IN_FLIGHT",
  "RECONCILIATION_REQUIRED",
] as const;

export type KnownBlocker = (typeof knownBlockers)[number];

export function isKnownBlocker(code: string): code is KnownBlocker {
  return (knownBlockers as readonly string[]).includes(code);
}

export const knownReasonCodes = [
  "CHANGED_MIND",
  "ORDERED_BY_MISTAKE",
  "WAIT_TOO_LONG",
  "CUSTOMER_REQUEST",
  "ITEM_UNAVAILABLE",
  "KITCHEN_ERROR",
  "OTHER",
] as const;

export type KnownReasonCode = (typeof knownReasonCodes)[number];

export function isKnownReasonCode(code: string): code is KnownReasonCode {
  return (knownReasonCodes as readonly string[]).includes(code);
}
